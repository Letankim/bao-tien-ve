import { decryptSecret, randomId, sha256Hex } from '../lib/crypto';
import { formatZaloMessage, last4Digits } from '../lib/format';
import { sendZaloMessage, type ZaloApiResult } from '../lib/zalo';
import { parseNotification } from '../parsers';
import type { ParsedTransaction, RawNotification } from '../parsers/types';

export type TransactionSource = 'ios_shortcut' | 'android' | 'sepay' | 'casso' | 'test';

export interface ActiveGroupWithBot {
  groupId: string;
  groupName: string;
  chatId: string;
  notifyIn: number;
  notifyOut: number;
  showBalance: number;
  accountFilter: string | null;
  vaFilter: string | null;
  botId: string;
  tokenEncrypted: string;
}

export interface ProcessorRepo {
  findVaLabel(shopId: string, vaCode: string): Promise<string | null>;
  insertTransactionIfUnique(tx: {
    id: string;
    shopId: string;
    source: TransactionSource;
    dedupHash: string;
    bankName: string;
    accountNumber: string | null;
    vaCode: string | null;
    vaLabel: string | null;
    direction: 'in' | 'out';
    amount: number;
    balance: number | null;
    content: string;
    referenceCode: string | null;
    occurredAt: string;
    createdAt: string;
  }): Promise<boolean>;
  listActiveGroupsWithBots(shopId: string): Promise<ActiveGroupWithBot[]>;
  insertDelivery(delivery: {
    id: string;
    transactionId: string;
    groupId: string;
    status: 'sent' | 'failed';
    messageText: string;
    responseBody: string;
    attempts: number;
    createdAt: string;
  }): Promise<void>;
  insertRawLog(log: {
    id: string;
    shopId: string;
    source: string;
    payloadJson: string;
    parseStatus: string;
    errorMessage: string | null;
    createdAt: string;
  }): Promise<void>;
  updateRawLogStatus(id: string, parseStatus: string, errorMessage: string | null): Promise<void>;
}

export function createD1ProcessorRepo(db: D1Database): ProcessorRepo {
  return {
    async findVaLabel(shopId: string, vaCode: string): Promise<string | null> {
      const row = await db
        .prepare('SELECT label FROM va_aliases WHERE shop_id = ? AND LOWER(va_code) = LOWER(?) LIMIT 1')
        .bind(shopId, vaCode)
        .first<{ label: string }>();
      return row?.label ?? null;
    },

    async insertTransactionIfUnique(tx): Promise<boolean> {
      try {
        await db
          .prepare(
            `INSERT INTO transactions (
              id, shop_id, source, dedup_hash, bank_name, account_number,
              va_code, va_label, direction, amount, balance, content,
              reference_code, occurred_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            tx.id,
            tx.shopId,
            tx.source,
            tx.dedupHash,
            tx.bankName,
            tx.accountNumber,
            tx.vaCode,
            tx.vaLabel,
            tx.direction,
            tx.amount,
            tx.balance,
            tx.content,
            tx.referenceCode,
            tx.occurredAt,
            tx.createdAt,
          )
          .run();
        return true;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        const msg = err instanceof Error ? err.message : String(err);
        if (code === '23505' || msg.includes('UNIQUE') || msg.includes('constraint')) {
          return false;
        }
        throw err;
      }
    },

    async listActiveGroupsWithBots(shopId: string): Promise<ActiveGroupWithBot[]> {
      const { results } = await db
        .prepare(
          `SELECT
            g.id AS "groupId",
            g.name AS "groupName",
            g.chat_id AS "chatId",
            g.notify_in AS "notifyIn",
            g.notify_out AS "notifyOut",
            g.show_balance AS "showBalance",
            g.account_filter AS "accountFilter",
            g.va_filter AS "vaFilter",
            b.id AS "botId",
            b.token_encrypted AS "tokenEncrypted"
          FROM zalo_groups g
          JOIN zalo_bots b ON b.id = g.bot_id
          WHERE g.shop_id = ?
            AND g.is_active = 1
            AND b.is_active = 1
            AND g.chat_id IS NOT NULL
            AND TRIM(g.chat_id) != ''`,
        )
        .bind(shopId)
        .all<ActiveGroupWithBot>();
      return results;
    },

    async insertDelivery(d): Promise<void> {
      await db
        .prepare(
          `INSERT INTO deliveries (
            id, transaction_id, group_id, status, message_text, response_body, attempts, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          d.id,
          d.transactionId,
          d.groupId,
          d.status,
          d.messageText,
          d.responseBody,
          d.attempts,
          d.createdAt,
        )
        .run();
    },

    async insertRawLog(log): Promise<void> {
      await db
        .prepare(
          `INSERT INTO raw_logs (
            id, shop_id, source, payload_json, parse_status, error_message, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          log.id,
          log.shopId,
          log.source,
          log.payloadJson,
          log.parseStatus,
          log.errorMessage,
          log.createdAt,
        )
        .run();
    },

    async updateRawLogStatus(id: string, parseStatus: string, errorMessage: string | null): Promise<void> {
      await db
        .prepare('UPDATE raw_logs SET parse_status = ?, error_message = ? WHERE id = ?')
        .bind(parseStatus, errorMessage, id)
        .run();
    },
  };
}

export async function computeDedupHash(tx: ParsedTransaction): Promise<string> {
  if (tx.referenceCode && tx.referenceCode.trim().length > 0) {
    return sha256Hex(
      `ref:${tx.referenceCode.trim().toUpperCase()}|${tx.direction}|${tx.amount}`,
    );
  }
  const last4 = last4Digits(tx.accountNumber);
  const contentKey = (tx.content || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 80);
  const occurredMs = new Date(tx.occurredAt).getTime();
  const minuteBucket = Number.isNaN(occurredMs) ? 0 : Math.floor(occurredMs / 60_000);
  return sha256Hex(`tx:${tx.direction}|${tx.amount}|${last4}|${contentKey}|${minuteBucket}`);
}

export interface DeliverySummary {
  groupId: string;
  groupName: string;
  status: 'sent' | 'failed' | 'dry_run';
  messageText: string;
  attempts: number;
  responseBody?: string;
}

export interface ProcessResult {
  status: 'processed' | 'duplicate';
  transactionId: string | null;
  messagePreview: string;
  deliveries: DeliverySummary[];
}

export interface ProcessorDeps {
  repo: ProcessorRepo;
  encryptionKey: string;
  sendMessage?: (botToken: string, chatId: string, text: string) => Promise<ZaloApiResult>;
  decryptToken?: (encrypted: string, masterKey: string) => Promise<string>;
}

function matchesGroupFilters(
  group: ActiveGroupWithBot,
  tx: ParsedTransaction & { vaLabel: string | null },
): boolean {
  if (tx.direction === 'in' && group.notifyIn !== 1) return false;
  if (tx.direction === 'out' && group.notifyOut !== 1) return false;

  if (group.accountFilter && group.accountFilter.trim().length > 0) {
    const needle = group.accountFilter.trim().toLowerCase();
    const acc = (tx.accountNumber ?? '').toLowerCase();
    const last4 = last4Digits(tx.accountNumber).toLowerCase();
    if (!acc.includes(needle) && last4 !== needle) {
      return false;
    }
  }

  if (group.vaFilter && group.vaFilter.trim().length > 0) {
    const needle = group.vaFilter.trim().toLowerCase();
    const vaCode = (tx.vaCode ?? '').toLowerCase();
    const vaLabel = (tx.vaLabel ?? '').toLowerCase();
    if (vaCode !== needle && vaLabel !== needle) {
      return false;
    }
  }

  return true;
}

export async function processIncomingTransaction(
  deps: ProcessorDeps,
  input: {
    shopId: string;
    source: TransactionSource;
    tx: ParsedTransaction;
    dryRun?: boolean;
  },
): Promise<ProcessResult> {
  const { tx, shopId, source, dryRun = false } = input;
  const vaLabel = tx.vaCode ? await deps.repo.findVaLabel(shopId, tx.vaCode) : null;
  const dedupHash = await computeDedupHash(tx);
  const nowIso = new Date().toISOString();
  const enrichedTx = { ...tx, vaLabel };
  const defaultPreview = formatZaloMessage(enrichedTx, { showBalance: false });

  let transactionId: string | null = null;
  if (!dryRun) {
    transactionId = randomId('tx');
    const inserted = await deps.repo.insertTransactionIfUnique({
      id: transactionId,
      shopId,
      source,
      dedupHash,
      bankName: tx.bankName,
      accountNumber: tx.accountNumber,
      vaCode: tx.vaCode,
      vaLabel,
      direction: tx.direction,
      amount: tx.amount,
      balance: tx.balance,
      content: tx.content,
      referenceCode: tx.referenceCode,
      occurredAt: tx.occurredAt,
      createdAt: nowIso,
    });
    if (!inserted) {
      return {
        status: 'duplicate',
        transactionId: null,
        messagePreview: defaultPreview,
        deliveries: [],
      };
    }
  }

  const groups = await deps.repo.listActiveGroupsWithBots(shopId);
  const matched = groups.filter((g) => matchesGroupFilters(g, enrichedTx));

  const sendFn = deps.sendMessage ?? sendZaloMessage;
  const decryptFn = deps.decryptToken ?? decryptSecret;
  const deliveries: DeliverySummary[] = [];

  for (const group of matched) {
    const messageText = formatZaloMessage(enrichedTx, {
      showBalance: group.showBalance === 1,
    });

    if (dryRun) {
      deliveries.push({
        groupId: group.groupId,
        groupName: group.groupName,
        status: 'dry_run',
        messageText,
        attempts: 0,
      });
      continue;
    }

    let botToken: string;
    try {
      botToken = await decryptFn(group.tokenEncrypted, deps.encryptionKey);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to decrypt bot token';
      await deps.repo.insertDelivery({
        id: randomId('dlv'),
        transactionId: transactionId!,
        groupId: group.groupId,
        status: 'failed',
        messageText,
        responseBody: errMsg,
        attempts: 1,
        createdAt: new Date().toISOString(),
      });
      deliveries.push({
        groupId: group.groupId,
        groupName: group.groupName,
        status: 'failed',
        messageText,
        attempts: 1,
        responseBody: errMsg,
      });
      continue;
    }

    let attempts = 1;
    let res = await sendFn(botToken, group.chatId, messageText);
    if (!res.ok && (res.status === 0 || res.status >= 500)) {
      attempts = 2;
      res = await sendFn(botToken, group.chatId, messageText);
    }

    const deliveryStatus: 'sent' | 'failed' = res.ok ? 'sent' : 'failed';
    await deps.repo.insertDelivery({
      id: randomId('dlv'),
      transactionId: transactionId!,
      groupId: group.groupId,
      status: deliveryStatus,
      messageText,
      responseBody: res.body,
      attempts,
      createdAt: new Date().toISOString(),
    });
    deliveries.push({
      groupId: group.groupId,
      groupName: group.groupName,
      status: deliveryStatus,
      messageText,
      attempts,
      responseBody: res.body,
    });
  }

  return {
    status: 'processed',
    transactionId,
    messagePreview: deliveries[0]?.messageText ?? defaultPreview,
    deliveries,
  };
}

export interface RawIngestResult {
  status: 'processed' | 'duplicate' | 'ignored';
  parsed: ParsedTransaction | null;
  messagePreview: string | null;
  deliveries: DeliverySummary[];
}

export async function handleRawNotificationIngest(
  deps: ProcessorDeps,
  input: {
    shopId: string;
    source: 'ios_shortcut' | 'android' | 'test';
    raw: RawNotification;
    dryRun?: boolean;
  },
): Promise<RawIngestResult> {
  const { shopId, source, raw, dryRun = false } = input;
  const logId = randomId('raw');

  if (!dryRun) {
    await deps.repo.insertRawLog({
      id: logId,
      shopId,
      source,
      payloadJson: JSON.stringify(raw).slice(0, 8000),
      parseStatus: 'pending',
      errorMessage: null,
      createdAt: new Date().toISOString(),
    });
  }

  const parsed = parseNotification(raw);
  if (!parsed) {
    if (!dryRun) {
      await deps.repo.updateRawLogStatus(
        logId,
        'ignored',
        'Không nhận diện được biến động số dư hợp lệ',
      );
    }
    return {
      status: 'ignored',
      parsed: null,
      messagePreview: null,
      deliveries: [],
    };
  }

  try {
    const result = await processIncomingTransaction(deps, {
      shopId,
      source,
      tx: parsed,
      dryRun,
    });

    if (!dryRun) {
      await deps.repo.updateRawLogStatus(
        logId,
        result.status === 'duplicate' ? 'duplicate' : 'parsed',
        null,
      );
    }

    return {
      status: result.status,
      parsed,
      messagePreview: result.messagePreview,
      deliveries: result.deliveries,
    };
  } catch (err) {
    if (!dryRun) {
      const msg = err instanceof Error ? err.message : 'Processing failed';
      await deps.repo.updateRawLogStatus(logId, 'failed', msg.slice(0, 500));
    }
    throw err;
  }
}
