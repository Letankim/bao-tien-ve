import { Hono } from 'hono';
import { z } from 'zod';
import { MAX_BODY_BYTES, RATE_LIMITS } from '../config/limits';
import { getEncryptionKey } from '../lib/auth';
import { decryptSecret, randomId, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { checkRateLimit, getClientIp, recordAuditLog } from '../lib/security';
import { parseZaloWebhookUpdate, sendZaloMessage } from '../lib/zalo';
import {
  createD1ProcessorRepo,
  handleRawNotificationIngest,
  processIncomingTransaction,
} from '../services/processor';
import type { AppEnv, Shop, ZaloBot, ZaloGroup } from '../types';
import { normalizeCassoPayload, verifyCassoRequest } from '../webhooks/casso';
import { normalizeSepayPayload, verifySepayRequest } from '../webhooks/sepay';

const iosIngestSchema = z.object({
  app: z.string().max(100).nullish(),
  title: z.string().max(300).nullish(),
  body: z.string().max(4000).nullish(),
  received_at: z.string().max(100).nullish(),
  receivedAt: z.string().max(100).nullish(),
  dry_run: z.boolean().nullish(),
  ping: z.boolean().nullish(),
});

export const ingestRoutes = new Hono<AppEnv>();

import type { Context } from 'hono';

async function handleDeviceNotificationIngest(
  c: Context<AppEnv>,
  source: 'ios_shortcut' | 'android',
): Promise<Response> {
  const apiKey = c.req.header('x-api-key')?.trim();
  if (!apiKey) {
    return c.json({ ok: false, error: 'Missing x-api-key' }, 401);
  }

  const keyHash = await sha256Hex(apiKey);
  const rl = await checkRateLimit(
    c.env.DB,
    `ingest:${keyHash}`,
    RATE_LIMITS.ingestIos.limit,
    RATE_LIMITS.ingestIos.windowMs,
  );
  if (!rl.allowed) {
    return c.json({ ok: false, error: 'Rate limit exceeded' }, 429);
  }

  const shop = await c.env.DB.prepare('SELECT * FROM shops WHERE ingest_api_key = ? LIMIT 1')
    .bind(apiKey)
    .first<Shop>();
  if (!shop || !timingSafeEqual(apiKey, shop.ingest_api_key)) {
    return c.json({ ok: false, error: 'Invalid API key' }, 401);
  }
  if (shop.is_active !== 1) {
    return c.json({ ok: false, error: 'Shop is inactive' }, 403);
  }

  const rawText = await c.req.text();
  if (rawText.length > MAX_BODY_BYTES) {
    return c.json({ ok: false, error: 'Payload too large' }, 413);
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawText);
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const parsedInput = iosIngestSchema.safeParse(jsonBody);
  if (!parsedInput.success) {
    return c.json({ ok: false, error: 'Invalid payload', details: parsedInput.error.flatten() }, 400);
  }

  const data = parsedInput.data;
  const repo = createD1ProcessorRepo(c.env.DB);
  const trimmedBody = data.body?.trim() ?? '';
  const isPing =
    data.ping === true || !trimmedBody || /^(ping|test|3do[-_\s]?ping)$/i.test(trimmedBody);

  if (isPing) {
    await repo.insertRawLog({
      id: randomId('raw'),
      shopId: shop.id,
      source,
      payloadJson: JSON.stringify({
        ping: true,
        app: data.app || source,
        title: data.title || 'Kiểm tra kết nối',
        body: trimmedBody || 'ping',
      }),
      parseStatus: 'ping_ok',
      errorMessage: null,
      createdAt: new Date().toISOString(),
    });
    return c.json({
      ok: true,
      status: 'ping_ok',
      message:
        'Kết nối 3DO Money thành công! Thiết bị đã sẵn sàng gửi thông báo biến động số dư.',
    });
  }

  const result = await handleRawNotificationIngest(
    {
      repo,
      encryptionKey: getEncryptionKey(c.env),
    },
    {
      shopId: shop.id,
      source,
      raw: {
        app: data.app ?? undefined,
        title: data.title ?? undefined,
        body: trimmedBody,
        receivedAt: data.received_at ?? data.receivedAt ?? undefined,
      },
      dryRun: data.dry_run ?? false,
    },
  );

  return c.json({
    ok: true,
    status: result.status,
    parsed: result.parsed,
    messagePreview: result.messagePreview,
    deliveries: result.deliveries,
  });
}

ingestRoutes.post('/api/ingest/ios', (c) => handleDeviceNotificationIngest(c, 'ios_shortcut'));
ingestRoutes.post('/api/ingest/android', (c) => handleDeviceNotificationIngest(c, 'android'));

ingestRoutes.post('/api/webhooks/sepay/:shopId', async (c) => {
  const shopId = c.req.param('shopId');
  const shop = await c.env.DB.prepare('SELECT * FROM shops WHERE id = ? LIMIT 1')
    .bind(shopId)
    .first<Shop>();
  if (!shop) {
    return c.json({ success: false, error: 'Shop not found' }, 404);
  }
  if (shop.is_active !== 1) {
    return c.json({ success: false, error: 'Shop is inactive' }, 403);
  }

  const rawBody = await c.req.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return c.json({ success: false, error: 'Payload too large' }, 413);
  }

  const valid = await verifySepayRequest(c.req.raw.headers, rawBody, shop.sepay_api_key);
  if (!valid) {
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }

  const repo = createD1ProcessorRepo(c.env.DB);
  const logId = randomId('raw');
  await repo.insertRawLog({
    id: logId,
    shopId: shop.id,
    source: 'sepay',
    payloadJson: rawBody.slice(0, 8000),
    parseStatus: 'pending',
    errorMessage: null,
    createdAt: new Date().toISOString(),
  });

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    await repo.updateRawLogStatus(logId, 'failed', 'Invalid JSON');
    return c.json({ success: false, error: 'Invalid JSON' }, 400);
  }

  const tx = normalizeSepayPayload(payload);
  if (!tx) {
    await repo.updateRawLogStatus(logId, 'ignored', 'Payload skipped or zero amount');
    return c.json({ success: true, status: 'ignored' });
  }

  const result = await processIncomingTransaction(
    { repo, encryptionKey: getEncryptionKey(c.env) },
    { shopId: shop.id, source: 'sepay', tx },
  );
  await repo.updateRawLogStatus(logId, result.status === 'duplicate' ? 'duplicate' : 'parsed', null);

  return c.json({ success: true, status: result.status, deliveries: result.deliveries });
});

ingestRoutes.post('/api/webhooks/casso/:shopId', async (c) => {
  const shopId = c.req.param('shopId');
  const shop = await c.env.DB.prepare('SELECT * FROM shops WHERE id = ? LIMIT 1')
    .bind(shopId)
    .first<Shop>();
  if (!shop) {
    return c.json({ error: 1, message: 'Shop not found' }, 404);
  }
  if (shop.is_active !== 1) {
    return c.json({ error: 1, message: 'Shop is inactive' }, 403);
  }

  const rawBody = await c.req.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return c.json({ error: 1, message: 'Payload too large' }, 413);
  }

  const valid = await verifyCassoRequest(c.req.raw.headers, rawBody, shop.casso_secret);
  if (!valid) {
    return c.json({ error: 1, message: 'Unauthorized' }, 401);
  }

  const repo = createD1ProcessorRepo(c.env.DB);
  const logId = randomId('raw');
  await repo.insertRawLog({
    id: logId,
    shopId: shop.id,
    source: 'casso',
    payloadJson: rawBody.slice(0, 8000),
    parseStatus: 'pending',
    errorMessage: null,
    createdAt: new Date().toISOString(),
  });

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    await repo.updateRawLogStatus(logId, 'failed', 'Invalid JSON');
    return c.json({ error: 1, message: 'Invalid JSON' }, 400);
  }

  const txs = normalizeCassoPayload(payload);
  if (txs.length === 0) {
    await repo.updateRawLogStatus(logId, 'ignored', 'No valid transactions in Casso payload');
    return c.json({ error: 0, results: [] });
  }

  const results = [];
  for (const tx of txs) {
    const res = await processIncomingTransaction(
      { repo, encryptionKey: getEncryptionKey(c.env) },
      { shopId: shop.id, source: 'casso', tx },
    );
    results.push({ status: res.status, transactionId: res.transactionId });
  }
  await repo.updateRawLogStatus(logId, 'parsed', null);

  return c.json({ error: 0, results });
});

ingestRoutes.post('/api/webhooks/zalo/:botId', async (c) => {
  const botId = c.req.param('botId');
  const bot = await c.env.DB.prepare('SELECT * FROM zalo_bots WHERE id = ? LIMIT 1')
    .bind(botId)
    .first<ZaloBot>();
  if (!bot) {
    return c.json({ ok: false, error: 'Bot not found' }, 404);
  }
  if (bot.is_active !== 1) {
    return c.json({ ok: false, error: 'Bot is inactive' }, 403);
  }

  const repo = createD1ProcessorRepo(c.env.DB);
  const secretHeader =
    c.req.header('X-Bot-Api-Secret-Token') ?? c.req.header('x-bot-api-secret-token') ?? '';
  if (!secretHeader || !timingSafeEqual(secretHeader, bot.webhook_secret)) {
    console.warn(`[ZALO WEBHOOK] Secret mismatch for bot ${bot.id}`);
    await repo.insertRawLog({
      id: randomId('raw'),
      shopId: bot.shop_id,
      source: 'zalo_webhook',
      payloadJson: JSON.stringify({ hasSecretHeader: Boolean(secretHeader), botId: bot.id }),
      parseStatus: 'failed',
      errorMessage: 'Invalid X-Bot-Api-Secret-Token',
      createdAt: new Date().toISOString(),
    });
    return c.json({ ok: false, error: 'Invalid webhook secret' }, 401);
  }

  const rawBody = await c.req.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return c.json({ ok: false, error: 'Payload too large' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const update = parseZaloWebhookUpdate(body);
  const rawLogId = randomId('raw');
  await repo.insertRawLog({
    id: rawLogId,
    shopId: bot.shop_id,
    source: 'zalo_webhook',
    payloadJson: rawBody.slice(0, 8000),
    parseStatus: 'pending',
    errorMessage: null,
    createdAt: new Date().toISOString(),
  });

  console.log(
    `[ZALO WEBHOOK] bot=${bot.id} event=${update?.eventName ?? ''} chatId=${update?.chatId ?? 'null'} chatType=${update?.chatType ?? ''} text=${(update?.text ?? '').slice(0, 80)}`,
  );

  if (update?.chatId && update.text) {
    const codeMatch = update.text.match(/(?<!\d)(\d{6})(?!\d)/);
    if (codeMatch) {
      const code = codeMatch[1];
      const nowIso = new Date().toISOString();
      const linkedGroup = await c.env.DB.prepare(
        `UPDATE zalo_groups
         SET chat_id = ?, link_code = NULL, link_code_expires_at = NULL
         WHERE bot_id = ? AND link_code = ? AND link_code_expires_at > ?
         RETURNING *`,
      )
        .bind(update.chatId, bot.id, code, nowIso)
        .first<ZaloGroup>();

      if (linkedGroup) {
        await repo.updateRawLogStatus(rawLogId, 'linked', null);
        await recordAuditLog(c.env.DB, {
          shopId: linkedGroup.shop_id,
          action: 'group_linked',
          targetId: linkedGroup.id,
          ip: getClientIp(c),
          metadata: { chatId: update.chatId, botId: bot.id },
        });

        try {
          const botToken = await decryptSecret(bot.token_encrypted, getEncryptionKey(c.env));
          await sendZaloMessage(
            botToken,
            update.chatId,
            `Đã liên kết nhóm "${linkedGroup.name}" thành công! Bot sẽ tự động báo giao dịch tại đây.`,
          );
        } catch {
          // Linking already succeeded atomically in DB; ignore confirmation reply errors
        }
        return c.json({ ok: true });
      }

      const expiredGroup = await c.env.DB.prepare(
        'SELECT id, name FROM zalo_groups WHERE bot_id = ? AND link_code = ? LIMIT 1',
      )
        .bind(bot.id, code)
        .first<{ id: string; name: string }>();
      if (expiredGroup) {
        await repo.updateRawLogStatus(rawLogId, 'ignored', 'Mã liên kết đã hết hạn');
        try {
          const botToken = await decryptSecret(bot.token_encrypted, getEncryptionKey(c.env));
          await sendZaloMessage(
            botToken,
            update.chatId,
            `Mã liên kết ${code} của nhóm "${expiredGroup.name}" đã hết hạn. Vui lòng bấm "Mã mới" trên web 3DO Money rồi gửi lại.`,
          );
        } catch {
          // ignore reply failure
        }
        return c.json({ ok: true });
      }
    }

    if (/(?:^|\s)\/?(?:id|chatid)\b/i.test(update.text)) {
      await repo.updateRawLogStatus(rawLogId, 'parsed', null);
      try {
        const botToken = await decryptSecret(bot.token_encrypted, getEncryptionKey(c.env));
        await sendZaloMessage(
          botToken,
          update.chatId,
          `ID trò chuyện (chat_id): ${update.chatId}`,
        );
      } catch {
        // ignore reply failure
      }
      return c.json({ ok: true });
    }
  }

  await repo.updateRawLogStatus(
    rawLogId,
    'ignored',
    update?.chatId
      ? 'Không khớp mã liên kết 6 số đang chờ'
      : 'Không tìm thấy chat_id trong payload Zalo',
  );

  return c.json({ ok: true });
});
