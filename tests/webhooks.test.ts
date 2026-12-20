import { describe, expect, it } from 'vitest';
import { hmacHex } from '../src/lib/crypto';
import { parseZaloWebhookUpdate } from '../src/lib/zalo';
import { normalizeCassoPayload, sortObj, verifyCassoRequest } from '../src/webhooks/casso';
import { normalizeSepayPayload, verifySepayRequest } from '../src/webhooks/sepay';

describe('SePay webhook adapter', () => {
  it('verifies Authorization: Apikey header', async () => {
    const headers = new Headers({ Authorization: 'Apikey sp_secret_123' });
    expect(await verifySepayRequest(headers, '{}', 'sp_secret_123')).toBe(true);
    expect(await verifySepayRequest(headers, '{}', 'wrong')).toBe(false);
    expect(await verifySepayRequest(new Headers(), '{}', 'sp_secret_123')).toBe(false);
    expect(await verifySepayRequest(headers, '{}', null)).toBe(false);
  });

  it('normalizes SePay incoming & outgoing payloads', () => {
    const txIn = normalizeSepayPayload({
      id: 92704,
      gateway: 'Vietcombank',
      transactionDate: '2026-12-14 13:52:00',
      accountNumber: '101756548',
      subAccount: 'VA001',
      content: 'NGUYEN THI LAN chuyen tien dat hoa',
      transferType: 'in',
      transferAmount: 185000,
      accumulated: 12500000,
      referenceCode: 'FT26012345',
    });
    expect(txIn).not.toBeNull();
    expect(txIn!.bankName).toBe('Vietcombank');
    expect(txIn!.direction).toBe('in');
    expect(txIn!.amount).toBe(185000);
    expect(txIn!.vaCode).toBe('VA001');
    expect(txIn!.referenceCode).toBe('FT26012345');

    const txOut = normalizeSepayPayload({
      id: 92705,
      gateway: 'MBBank',
      transactionDate: '2026-12-14 14:00:00',
      accountNumber: '0987654321',
      transferType: 'out',
      transferAmount: 50000,
      description: 'Rut tien',
    });
    expect(txOut!.direction).toBe('out');
    expect(txOut!.referenceCode).toBe('SEPAY-92705');
  });
});

describe('Casso webhook adapter', () => {
  it('verifies X-Casso-Signature using HMAC-SHA512 over sorted JSON', async () => {
    const secret = 'casso_secret_key_xyz';
    const payload = {
      error: 0,
      data: {
        zKey: 'last',
        aKey: 'first',
        nested: { b: 2, a: 1 },
      },
    };
    const rawBody = JSON.stringify(payload);
    const timestamp = '1734924830020';
    const sortedJson = JSON.stringify(sortObj(payload));
    const sig = await hmacHex('SHA-512', secret, `${timestamp}.${sortedJson}`);

    const headers = new Headers({
      'X-Casso-Signature': `t=${timestamp},v1=${sig}`,
    });
    expect(await verifyCassoRequest(headers, rawBody, secret, { nowMs: 1734924830020 })).toBe(true);
    // Rejects expired signature (> 5 minutes old)
    expect(
      await verifyCassoRequest(headers, rawBody, secret, { nowMs: 1734924830020 + 6 * 60 * 1000 }),
    ).toBe(false);

    const badHeaders = new Headers({
      'X-Casso-Signature': `t=${timestamp},v1=deadbeef`,
    });
    expect(await verifyCassoRequest(badHeaders, rawBody, secret, { nowMs: 1734924830020 })).toBe(false);
  });

  it('verifies legacy v1 secure-token header', async () => {
    const headers = new Headers({ 'secure-token': 'legacy_tok' });
    expect(await verifyCassoRequest(headers, '{}', 'legacy_tok')).toBe(true);
    expect(await verifyCassoRequest(headers, '{}', 'other')).toBe(false);
  });

  it('normalizes both Casso v2 single object and v1 array payloads', () => {
    const v2 = normalizeCassoPayload({
      error: 0,
      data: {
        id: 5789,
        reference: 'TF210415',
        description: 'Khanhnm chuyen tien',
        amount: 193000,
        runningBalance: 1070904,
        transactionDateTime: '2026-12-14 13:52:00',
        accountNumber: '8007041026548',
        bankName: 'ACB',
        virtualAccountNumber: 'VA001',
      },
    });
    expect(v2).toHaveLength(1);
    expect(v2[0].direction).toBe('in');
    expect(v2[0].amount).toBe(193000);
    expect(v2[0].vaCode).toBe('VA001');

    const v1 = normalizeCassoPayload({
      error: 0,
      data: [
        {
          id: 1,
          tid: 'TID1',
          description: 'Chi phi',
          amount: -45000,
          cusum_balance: 500000,
          when: '2026-12-14 15:00:00',
          bankSubAccId: '123456',
          bankAbbreviation: 'VCB',
        },
      ],
    });
    expect(v1).toHaveLength(1);
    expect(v1[0].direction).toBe('out');
    expect(v1[0].amount).toBe(45000);
    expect(v1[0].accountNumber).toBe('123456');
  });
});

describe('Zalo webhook payload parser', () => {
  it('extracts chatId, chatType and text from GROUP and PRIVATE events', () => {
    const groupUpdate = parseZaloWebhookUpdate({
      event_name: 'message.text.received',
      message: {
        message_id: 'm1',
        chat: { chat_type: 'GROUP', id: 'zgr-123456' },
        from: { id: 'u1', display_name: 'Lan' },
        text: '@bot 482910',
      },
    });
    expect(groupUpdate?.chatId).toBe('zgr-123456');
    expect(groupUpdate?.chatType).toBe('GROUP');
    expect(groupUpdate?.text).toBe('@bot 482910');

    const privateUpdate = parseZaloWebhookUpdate({
      event_name: 'message.text.received',
      message: {
        chat: { chat_type: 'PRIVATE', id: '818e7bf147beaee0f7af' },
        from: { display_name: 'Minh' },
        text: 'hello',
      },
    });
    expect(privateUpdate?.chatId).toBe('818e7bf147beaee0f7af');
    expect(privateUpdate?.chatType).toBe('PRIVATE');
  });

  it('supports wrapped result/data envelopes and recipient.id group format', () => {
    const wrapped = parseZaloWebhookUpdate({
      ok: true,
      result: {
        event_name: 'message.text.received',
        message: {
          chat: { id: 'zgr-wrapped-1', chat_type: 'GROUP' },
          text: '@Bot 3Do Thu Ngân 110113',
        },
      },
    });
    expect(wrapped?.chatId).toBe('zgr-wrapped-1');
    expect(wrapped?.chatType).toBe('GROUP');
    expect(wrapped?.text).toBe('@Bot 3Do Thu Ngân 110113');

    const recipientFormat = parseZaloWebhookUpdate({
      event_name: 'user_send_group_text',
      chat_type: 'group',
      recipient: { id: 'f414c8f76fa586fbdfb4' },
      sender: { id: 'u99', name: 'Kim' },
      message: { text: '@Bot 110113' },
    });
    expect(recipientFormat?.chatId).toBe('f414c8f76fa586fbdfb4');
    expect(recipientFormat?.chatType).toBe('group');
    expect(recipientFormat?.text).toBe('@Bot 110113');
    expect(recipientFormat?.senderName).toBe('Kim');
  });
});
