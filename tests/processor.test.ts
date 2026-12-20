import { describe, expect, it } from 'vitest';
import { encryptSecret } from '../src/lib/crypto';
import type { ParsedTransaction } from '../src/parsers/types';
import {
  processIncomingTransaction,
  type ActiveGroupWithBot,
  type ProcessorRepo,
} from '../src/services/processor';

const MASTER_KEY = 'test-master-encryption-key-32-chars-minimum';

function createMemoryRepo(opts: {
  vaAliases?: Record<string, string>;
  groups: ActiveGroupWithBot[];
}): ProcessorRepo & {
  txs: Array<{ dedupHash: string; vaLabel: string | null }>;
  deliveries: Array<{ groupId: string; status: string; messageText: string; attempts: number }>;
} {
  const seenHashes = new Set<string>();
  const txs: Array<{ dedupHash: string; vaLabel: string | null }> = [];
  const deliveries: Array<{
    groupId: string;
    status: string;
    messageText: string;
    attempts: number;
  }> = [];

  return {
    txs,
    deliveries,
    async findVaLabel(_shopId, vaCode) {
      return opts.vaAliases?.[vaCode.toUpperCase()] ?? null;
    },
    async insertTransactionIfUnique(tx) {
      if (seenHashes.has(tx.dedupHash)) {
        return false;
      }
      seenHashes.add(tx.dedupHash);
      txs.push({ dedupHash: tx.dedupHash, vaLabel: tx.vaLabel });
      return true;
    },
    async listActiveGroupsWithBots() {
      return opts.groups;
    },
    async insertDelivery(d) {
      deliveries.push({
        groupId: d.groupId,
        status: d.status,
        messageText: d.messageText,
        attempts: d.attempts,
      });
    },
    async insertRawLog() {},
    async updateRawLogStatus() {},
  };
}

const sampleTxIn: ParsedTransaction = {
  bankName: 'Vietcombank',
  accountNumber: '101756548',
  vaCode: 'VA001',
  direction: 'in',
  amount: 185000,
  balance: 12500000,
  content: 'NGUYEN THI LAN chuyen tien dat hoa',
  referenceCode: 'FT261214001',
  occurredAt: '2026-12-14T06:52:00.000Z',
};

describe('Transaction processor service', () => {
  it('deduplicates identical transactions and maps VA alias', async () => {
    const tokenEnc = await encryptSecret('bot_tok_1', MASTER_KEY);
    const repo = createMemoryRepo({
      vaAliases: { VA001: 'VA Quầy 1' },
      groups: [
        {
          groupId: 'g1',
          groupName: 'Thu ngân',
          chatId: 'zgr-1',
          notifyIn: 1,
          notifyOut: 0,
          showBalance: 0,
          accountFilter: null,
          vaFilter: null,
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
      ],
    });

    const sentCalls: Array<{ chatId: string; text: string }> = [];
    const deps = {
      repo,
      encryptionKey: MASTER_KEY,
      sendMessage: async (_tok: string, chatId: string, text: string) => {
        sentCalls.push({ chatId, text });
        return { ok: true, status: 200, body: '{"ok":true}' };
      },
    };

    const first = await processIncomingTransaction(deps, {
      shopId: 'shop1',
      source: 'ios_shortcut',
      tx: sampleTxIn,
    });
    expect(first.status).toBe('processed');
    expect(sentCalls).toHaveLength(1);
    expect(sentCalls[0].text).toContain('VA Quầy 1');
    expect(sentCalls[0].text).not.toContain('Số dư:');

    const second = await processIncomingTransaction(deps, {
      shopId: 'shop1',
      source: 'sepay',
      tx: sampleTxIn,
    });
    expect(second.status).toBe('duplicate');
    expect(sentCalls).toHaveLength(1);
  });

  it('routes to multiple groups based on direction, account_filter, va_filter, and show_balance', async () => {
    const tokenEnc = await encryptSecret('bot_tok_1', MASTER_KEY);
    const repo = createMemoryRepo({
      vaAliases: { VA001: 'VA Quầy 1' },
      groups: [
        {
          groupId: 'g_cashier',
          groupName: 'Thu ngân Quầy 1',
          chatId: 'zgr-cashier',
          notifyIn: 1,
          notifyOut: 0,
          showBalance: 0,
          accountFilter: '6548',
          vaFilter: 'VA Quầy 1',
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
        {
          groupId: 'g_owner',
          groupName: 'Chủ shop',
          chatId: 'zgr-owner',
          notifyIn: 1,
          notifyOut: 1,
          showBalance: 1,
          accountFilter: null,
          vaFilter: null,
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
        {
          groupId: 'g_other_va',
          groupName: 'Quầy 2',
          chatId: 'zgr-q2',
          notifyIn: 1,
          notifyOut: 0,
          showBalance: 0,
          accountFilter: null,
          vaFilter: 'VA002',
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
      ],
    });

    const sentByChat = new Map<string, string>();
    const deps = {
      repo,
      encryptionKey: MASTER_KEY,
      sendMessage: async (_tok: string, chatId: string, text: string) => {
        sentByChat.set(chatId, text);
        return { ok: true, status: 200, body: '{"ok":true}' };
      },
    };

    const resIn = await processIncomingTransaction(deps, {
      shopId: 'shop1',
      source: 'ios_shortcut',
      tx: sampleTxIn,
    });
    expect(resIn.deliveries).toHaveLength(2);
    expect(sentByChat.get('zgr-cashier')).not.toContain('Số dư:');
    expect(sentByChat.get('zgr-owner')).toContain('Số dư: 12.500.000 đ');
    expect(sentByChat.has('zgr-q2')).toBe(false);

    sentByChat.clear();
    await processIncomingTransaction(deps, {
      shopId: 'shop1',
      source: 'ios_shortcut',
      tx: {
        ...sampleTxIn,
        direction: 'out',
        amount: 50000,
        referenceCode: 'FT_OUT_1',
      },
    });
    expect(sentByChat.has('zgr-cashier')).toBe(false);
    expect(sentByChat.get('zgr-owner')).toContain('Tiền ra: -50.000 đ');
  });

  it('retries once on 5xx error and records attempts=2', async () => {
    const tokenEnc = await encryptSecret('bot_tok_1', MASTER_KEY);
    const repo = createMemoryRepo({
      groups: [
        {
          groupId: 'g1',
          groupName: 'Thu ngân',
          chatId: 'zgr-1',
          notifyIn: 1,
          notifyOut: 0,
          showBalance: 0,
          accountFilter: null,
          vaFilter: null,
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
      ],
    });

    let callCount = 0;
    const res = await processIncomingTransaction(
      {
        repo,
        encryptionKey: MASTER_KEY,
        sendMessage: async () => {
          callCount++;
          if (callCount === 1) {
            return { ok: false, status: 502, body: 'Bad Gateway' };
          }
          return { ok: true, status: 200, body: '{"ok":true}' };
        },
      },
      { shopId: 'shop1', source: 'ios_shortcut', tx: sampleTxIn },
    );

    expect(callCount).toBe(2);
    expect(res.deliveries[0].status).toBe('sent');
    expect(res.deliveries[0].attempts).toBe(2);
    expect(repo.deliveries[0].attempts).toBe(2);
  });

  it('does not insert transaction or call sendMessage in dryRun mode', async () => {
    const tokenEnc = await encryptSecret('bot_tok_1', MASTER_KEY);
    const repo = createMemoryRepo({
      groups: [
        {
          groupId: 'g1',
          groupName: 'Thu ngân',
          chatId: 'zgr-1',
          notifyIn: 1,
          notifyOut: 0,
          showBalance: 0,
          accountFilter: null,
          vaFilter: null,
          botId: 'b1',
          tokenEncrypted: tokenEnc,
        },
      ],
    });

    let called = false;
    const res = await processIncomingTransaction(
      {
        repo,
        encryptionKey: MASTER_KEY,
        sendMessage: async () => {
          called = true;
          return { ok: true, status: 200, body: '{}' };
        },
      },
      { shopId: 'shop1', source: 'test', tx: sampleTxIn, dryRun: true },
    );

    expect(called).toBe(false);
    expect(repo.txs).toHaveLength(0);
    expect(res.deliveries[0].status).toBe('dry_run');
  });
});
