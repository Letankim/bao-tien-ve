import { Hono } from 'hono';
import { z } from 'zod';
import {
  LINK_CODE_TTL_MS,
  MAX_BOTS_PER_SHOP,
  MAX_GROUPS_PER_SHOP,
  MAX_SHOPS_PER_USER,
  MAX_VA_PER_SHOP,
  RATE_LIMITS,
} from '../config/limits';
import { getEncryptionKey, requireAuthApi } from '../lib/auth';
import {
  decryptSecret,
  encryptSecret,
  generateLinkCode,
  randomHex,
  randomId,
} from '../lib/crypto';
import {
  checkRateLimit,
  getClientIp,
  getRequestOrigin,
  maskSecret,
  recordAuditLog,
  sanitizeShopForApi,
} from '../lib/security';
import { sendZaloMessage, setZaloWebhook } from '../lib/zalo';
import {
  buildAnalyticsReport,
  vnDateToUtcRange,
  type AnalyticsRow,
} from '../services/analytics';
import { buildMacroDroidTemplate, slugifyFilename } from '../services/macrodroid';
import { createD1ProcessorRepo, handleRawNotificationIngest } from '../services/processor';
import { getIosShortcutIcloudUrl } from '../services/settings';
import type {
  AppEnv,
  AuditLog,
  Delivery,
  RawLog,
  Shop,
  Transaction,
  VaAlias,
  ZaloBot,
} from '../types';

export const shopRoutes = new Hono<AppEnv>();

shopRoutes.use('/api/overview', requireAuthApi);
shopRoutes.use('/api/analytics', requireAuthApi);
shopRoutes.use('/api/transactions', requireAuthApi);
shopRoutes.use('/api/audit-logs', requireAuthApi);
shopRoutes.use('/api/shops', requireAuthApi);
shopRoutes.use('/api/shops/*', requireAuthApi);

async function findOwnedShop(db: D1Database, shopId: string, userId: string): Promise<Shop | null> {
  return db
    .prepare('SELECT * FROM shops WHERE id = ? AND user_id = ? LIMIT 1')
    .bind(shopId, userId)
    .first<Shop>();
}

function isPublicHttpsOrigin(origin: string): boolean {
  return (
    origin.startsWith('https://') &&
    !origin.includes('localhost') &&
    !origin.includes('127.0.0.1')
  );
}

function getVnStartOfDayUtc(): string {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate(), -7, 0, 0),
  ).toISOString();
}

function clampPagination(pageRaw?: string, sizeRaw?: string): { page: number; pageSize: number; offset: number } {
  const page = Math.max(1, Number.parseInt(pageRaw ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(sizeRaw ?? '20', 10) || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

shopRoutes.get('/api/analytics', async (c) => {
  const user = c.get('user')!;
  const shopId = c.req.query('shopId')?.trim();
  const source = c.req.query('source')?.trim();
  const range = vnDateToUtcRange(c.req.query('from'), c.req.query('to'));

  const baseWhere: string[] = ['s.user_id = ?'];
  const baseParams: unknown[] = [user.id];

  if (shopId) {
    baseWhere.push('t.shop_id = ?');
    baseParams.push(shopId);
  }
  if (source) {
    baseWhere.push('t.source = ?');
    baseParams.push(source);
  }

  const whereSql = baseWhere.join(' AND ');

  const [rowsRes, prevRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT t.shop_id, s.name AS shop_name, t.source, t.bank_name, t.direction, t.amount, t.occurred_at
       FROM transactions t
       JOIN shops s ON s.id = t.shop_id
       WHERE ${whereSql} AND t.occurred_at >= ? AND t.occurred_at <= ?
       ORDER BY t.occurred_at ASC
       LIMIT 10000`,
    )
      .bind(...baseParams, range.fromUtcIso, range.toUtcIso)
      .all<AnalyticsRow>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN t.direction = 'in' THEN t.amount ELSE 0 END), 0) AS prev_in
       FROM transactions t
       JOIN shops s ON s.id = t.shop_id
       WHERE ${whereSql} AND t.occurred_at >= ? AND t.occurred_at <= ?`,
    )
      .bind(...baseParams, range.prevFromUtcIso, range.prevToUtcIso)
      .first<{ prev_in: number }>(),
  ]);

  const report = buildAnalyticsReport(
    rowsRes.results,
    Number(prevRow?.prev_in ?? 0),
    range.dayKeys,
  );

  return c.json({
    ok: true,
    data: {
      range: { from: range.from, to: range.to },
      ...report,
    },
  });
});

shopRoutes.get('/api/overview', async (c) => {
  const user = c.get('user')!;
  const startOfVnDayUtc = getVnStartOfDayUtc();

  const [shopStats, botCountRow, groupStats, todayStats, recentTxRes, failedRes, unlinkedRes] =
    await Promise.all([
      c.env.DB.prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
         FROM shops WHERE user_id = ?`,
      )
        .bind(user.id)
        .first<{ total: number; active: number | null }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS total FROM zalo_bots b
         JOIN shops s ON s.id = b.shop_id WHERE s.user_id = ?`,
      )
        .bind(user.id)
        .first<{ total: number }>(),
      c.env.DB.prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN g.chat_id IS NULL OR TRIM(g.chat_id) = '' THEN 1 ELSE 0 END) AS unlinked
         FROM zalo_groups g
         JOIN shops s ON s.id = g.shop_id
         WHERE s.user_id = ?`,
      )
        .bind(user.id)
        .first<{ total: number; unlinked: number | null }>(),
      c.env.DB.prepare(
        `SELECT
           COUNT(CASE WHEN t.created_at >= ? AND t.direction = 'in' THEN 1 END) AS today_in_count,
           COALESCE(SUM(CASE WHEN t.created_at >= ? AND t.direction = 'in' THEN t.amount ELSE 0 END), 0) AS today_in_amount
         FROM transactions t
         JOIN shops s ON s.id = t.shop_id
         WHERE s.user_id = ?`,
      )
        .bind(startOfVnDayUtc, startOfVnDayUtc, user.id)
        .first<{ today_in_count: number; today_in_amount: number }>(),
      c.env.DB.prepare(
        `SELECT t.*, s.name AS shop_name
         FROM transactions t
         JOIN shops s ON s.id = t.shop_id
         WHERE s.user_id = ?
         ORDER BY t.created_at DESC
         LIMIT 10`,
      )
        .bind(user.id)
        .all<Transaction & { shop_name: string }>(),
      c.env.DB.prepare(
        `SELECT d.id, d.created_at, d.response_body, g.name AS group_name, s.id AS shop_id, s.name AS shop_name
         FROM deliveries d
         JOIN zalo_groups g ON g.id = d.group_id
         JOIN shops s ON s.id = g.shop_id
         WHERE s.user_id = ? AND d.status = 'failed'
         ORDER BY d.created_at DESC
         LIMIT 5`,
      )
        .bind(user.id)
        .all<{
          id: string;
          created_at: string;
          response_body: string | null;
          group_name: string;
          shop_id: string;
          shop_name: string;
        }>(),
      c.env.DB.prepare(
        `SELECT g.id, g.name AS group_name, g.link_code, s.id AS shop_id, s.name AS shop_name
         FROM zalo_groups g
         JOIN shops s ON s.id = g.shop_id
         WHERE s.user_id = ? AND (g.chat_id IS NULL OR TRIM(g.chat_id) = '')
         ORDER BY g.created_at DESC
         LIMIT 5`,
      )
        .bind(user.id)
        .all<{
          id: string;
          group_name: string;
          link_code: string | null;
          shop_id: string;
          shop_name: string;
        }>(),
    ]);

  const alerts = [
    ...unlinkedRes.results.map((u) => ({
      id: `unlinked-${u.id}`,
      type: 'warning' as const,
      title: `Nhóm "${u.group_name}" (${u.shop_name}) chưa liên kết Zalo`,
      description: u.link_code ? `Nhắn @bot ${u.link_code} trong nhóm để liên kết` : 'Tạo lại mã liên kết trong cửa hàng',
      shopId: u.shop_id,
    })),
    ...failedRes.results.map((f) => ({
      id: `failed-${f.id}`,
      type: 'error' as const,
      title: `Gửi Zalo thất bại tới "${f.group_name}" (${f.shop_name})`,
      description: f.response_body ?? 'Lỗi gọi Zalo Bot API',
      shopId: f.shop_id,
    })),
  ].slice(0, 10);

  return c.json({
    ok: true,
    data: {
      stats: {
        totalShops: Number(shopStats?.total ?? 0),
        activeShops: Number(shopStats?.active ?? 0),
        totalBots: Number(botCountRow?.total ?? 0),
        totalGroups: Number(groupStats?.total ?? 0),
        unlinkedGroups: Number(groupStats?.unlinked ?? 0),
        todayInCount: Number(todayStats?.today_in_count ?? 0),
        todayInAmount: Number(todayStats?.today_in_amount ?? 0),
        recentFailedDeliveries: failedRes.results.length,
      },
      recentTransactions: recentTxRes.results,
      alerts,
    },
  });
});

shopRoutes.get('/api/transactions', async (c) => {
  const user = c.get('user')!;
  const { page, pageSize, offset } = clampPagination(c.req.query('page'), c.req.query('pageSize'));
  const shopId = c.req.query('shopId')?.trim();
  const direction = c.req.query('direction')?.trim();
  const source = c.req.query('source')?.trim();
  const q = c.req.query('q')?.trim();

  const where: string[] = ['s.user_id = ?'];
  const params: unknown[] = [user.id];

  if (shopId) {
    where.push('t.shop_id = ?');
    params.push(shopId);
  }
  if (direction === 'in' || direction === 'out') {
    where.push('t.direction = ?');
    params.push(direction);
  }
  if (source) {
    where.push('t.source = ?');
    params.push(source);
  }
  if (q) {
    where.push('(t.content LIKE ? OR t.bank_name LIKE ? OR t.account_number LIKE ? OR t.va_label LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const whereSql = where.join(' AND ');
  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS total FROM transactions t JOIN shops s ON s.id = t.shop_id WHERE ${whereSql}`,
  )
    .bind(...params)
    .first<{ total: number }>();

  const { results } = await c.env.DB.prepare(
    `SELECT t.*, s.name AS shop_name
     FROM transactions t
     JOIN shops s ON s.id = t.shop_id
     WHERE ${whereSql}
     ORDER BY t.created_at DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, pageSize, offset)
    .all<Transaction & { shop_name: string }>();

  return c.json({
    ok: true,
    data: {
      items: results,
      total: Number(countRow?.total ?? 0),
      page,
      pageSize,
    },
  });
});

shopRoutes.get('/api/audit-logs', async (c) => {
  const user = c.get('user')!;
  const { page, pageSize, offset } = clampPagination(c.req.query('page'), c.req.query('pageSize'));

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs WHERE user_id = ?')
    .bind(user.id)
    .first<{ total: number }>();

  const { results } = await c.env.DB.prepare(
    `SELECT a.*, s.name AS shop_name
     FROM audit_logs a
     LEFT JOIN shops s ON s.id = a.shop_id
     WHERE a.user_id = ?
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(user.id, pageSize, offset)
    .all<AuditLog & { shop_name: string | null }>();

  return c.json({
    ok: true,
    data: {
      items: results,
      total: Number(countRow?.total ?? 0),
      page,
      pageSize,
    },
  });
});

shopRoutes.get('/api/shops', async (c) => {
  const user = c.get('user')!;
  const startOfVnDayUtc = getVnStartOfDayUtc();

  const { results } = await c.env.DB.prepare(
    `SELECT
      s.*,
      (SELECT COUNT(*) FROM zalo_bots b WHERE b.shop_id = s.id) AS bot_count,
      (SELECT COUNT(*) FROM zalo_groups g WHERE g.shop_id = s.id) AS group_count,
      COUNT(CASE WHEN t.created_at >= ? AND t.direction = 'in' THEN 1 END) AS today_in_count,
      COALESCE(SUM(CASE WHEN t.created_at >= ? AND t.direction = 'in' THEN t.amount ELSE 0 END), 0) AS today_in_amount
     FROM shops s
     LEFT JOIN transactions t ON t.shop_id = s.id
     WHERE s.user_id = ?
     GROUP BY s.id
     ORDER BY s.created_at DESC`,
  )
    .bind(startOfVnDayUtc, startOfVnDayUtc, user.id)
    .all<Shop & { bot_count: number; group_count: number; today_in_count: number; today_in_amount: number }>();

  const items = results.map((row) => ({
    ...sanitizeShopForApi(row),
    bot_count: Number(row.bot_count ?? 0),
    group_count: Number(row.group_count ?? 0),
    today_in_count: Number(row.today_in_count ?? 0),
    today_in_amount: Number(row.today_in_amount ?? 0),
  }));

  return c.json({ ok: true, data: items });
});

const createShopSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên cửa hàng').max(80),
  description: z.string().trim().max(300).optional(),
});

shopRoutes.post('/api/shops', async (c) => {
  const user = c.get('user')!;
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM shops WHERE user_id = ?')
    .bind(user.id)
    .first<{ total: number }>();
  if (Number(countRow?.total ?? 0) >= MAX_SHOPS_PER_USER) {
    return c.json({ ok: false, error: `Tối đa ${MAX_SHOPS_PER_USER} cửa hàng mỗi tài khoản` }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = createShopSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  const shopId = randomId('shop');
  const ingestKey = `btv_${randomHex(24)}`;
  const sepayKey = `sp_${randomHex(20)}`;
  const cassoSecret = `cs_${randomHex(20)}`;
  const nowIso = new Date().toISOString();
  const description = parsed.data.description ?? '';

  await c.env.DB.prepare(
    `INSERT INTO shops (id, user_id, name, description, is_active, ingest_api_key, sepay_api_key, casso_secret, created_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
  )
    .bind(shopId, user.id, parsed.data.name, description, ingestKey, sepayKey, cassoSecret, nowIso)
    .run();

  const shop: Shop = {
    id: shopId,
    user_id: user.id,
    name: parsed.data.name,
    description,
    is_active: 1,
    ingest_api_key: ingestKey,
    sepay_api_key: sepayKey,
    casso_secret: cassoSecret,
    created_at: nowIso,
  };

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId,
    action: 'shop_create',
    targetId: shopId,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { name: shop.name },
  });

  return c.json(
    {
      ok: true,
      data: {
        shop: sanitizeShopForApi(shop),
        initialKeys: { ingest: ingestKey, sepay: sepayKey, casso: cassoSecret },
      },
    },
    201,
  );
});

shopRoutes.get('/api/shops/:id', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const origin = getRequestOrigin(c);
  const startOfVnDayUtc = getVnStartOfDayUtc();

  const [botsRes, groupsRes, vaRes, statsRow, iosShortcutIcloudUrl] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, shop_id, name, is_active, created_at
       FROM zalo_bots WHERE shop_id = ? ORDER BY created_at DESC`,
    )
      .bind(shop.id)
      .all<Pick<ZaloBot, 'id' | 'shop_id' | 'name' | 'is_active' | 'created_at'>>(),
    c.env.DB.prepare(
      `SELECT id, shop_id, bot_id, chat_id, name, link_code, link_code_expires_at,
              notify_in, notify_out, show_balance, account_filter, va_filter, is_active, created_at
       FROM zalo_groups WHERE shop_id = ? ORDER BY created_at DESC`,
    )
      .bind(shop.id)
      .all(),
    c.env.DB.prepare('SELECT id, shop_id, va_code, label, created_at FROM va_aliases WHERE shop_id = ? ORDER BY va_code ASC')
      .bind(shop.id)
      .all<VaAlias>(),
    c.env.DB.prepare(
      `SELECT
        COUNT(CASE WHEN created_at >= ? AND direction = 'in' THEN 1 END) AS today_in_count,
        COALESCE(SUM(CASE WHEN created_at >= ? AND direction = 'in' THEN amount ELSE 0 END), 0) AS today_in_amount,
        COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE 0 END), 0) AS total_in_amount
       FROM transactions WHERE shop_id = ?`,
    )
      .bind(startOfVnDayUtc, startOfVnDayUtc, shop.id)
      .first<{ today_in_count: number; today_in_amount: number; total_in_amount: number }>(),
    getIosShortcutIcloudUrl(c.env),
  ]);

  const bots = botsRes.results.map((b) => ({
    ...b,
    webhook_url: `${origin}/api/webhooks/zalo/${b.id}`,
  }));

  return c.json({
    ok: true,
    data: {
      shop: sanitizeShopForApi(shop),
      bots,
      groups: groupsRes.results,
      vaAliases: vaRes.results,
      stats: {
        todayInCount: Number(statsRow?.today_in_count ?? 0),
        todayInAmount: Number(statsRow?.today_in_amount ?? 0),
        totalInAmount: Number(statsRow?.total_in_amount ?? 0),
      },
      origin,
      iosShortcutIcloudUrl,
    },
  });
});

shopRoutes.get('/api/shops/:id/device-status', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const sinceRaw = c.req.query('since')?.trim() ?? '';
  const sinceMs = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;

  const [iosRow, androidRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT created_at, parse_status
       FROM raw_logs
       WHERE shop_id = ? AND source = 'ios_shortcut'
       ORDER BY created_at DESC
       LIMIT 1`,
    )
      .bind(shop.id)
      .first<{ created_at: string; parse_status: string }>(),
    c.env.DB.prepare(
      `SELECT created_at, parse_status
       FROM raw_logs
       WHERE shop_id = ? AND source = 'android'
       ORDER BY created_at DESC
       LIMIT 1`,
    )
      .bind(shop.id)
      .first<{ created_at: string; parse_status: string }>(),
  ]);

  const buildStatus = (row: { created_at: string; parse_status: string } | null) => {
    const lastSeenAt = row?.created_at ?? null;
    const lastMs = lastSeenAt ? Date.parse(lastSeenAt) : Number.NaN;
    const recentHit =
      Number.isFinite(sinceMs) && Number.isFinite(lastMs) ? lastMs >= sinceMs : false;
    return {
      lastSeenAt,
      parseStatus: row?.parse_status ?? null,
      recentHit,
    };
  };

  return c.json({
    ok: true,
    data: {
      ios: buildStatus(iosRow),
      android: buildStatus(androidRow),
    },
  });
});

shopRoutes.get('/api/shops/:id/export/macrodroid', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const rl = await checkRateLimit(
    c.env.DB,
    `reveal:${user.id}`,
    RATE_LIMITS.revealKey.limit,
    RATE_LIMITS.revealKey.windowMs,
  );
  if (!rl.allowed) {
    return c.json(
      { ok: false, error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút', code: 'RATE_LIMITED' },
      429,
    );
  }

  const origin = getRequestOrigin(c);
  const template = buildMacroDroidTemplate({
    shopName: shop.name,
    endpointUrl: `${origin}/api/ingest/android`,
    apiKey: shop.ingest_api_key,
  });

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'macrodroid_export',
    targetId: shop.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });

  const slug = slugifyFilename(shop.name);
  return new Response(JSON.stringify(template, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="3do-money-${slug}.macro"`,
      'Cache-Control': 'no-store',
    },
  });
});

const updateShopSchema = z.object({
  name: z.string().trim().min(1, 'Tên cửa hàng không được trống').max(80).optional(),
  description: z.string().trim().max(300).optional(),
  is_active: z.boolean().optional(),
});

shopRoutes.patch('/api/shops/:id', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = updateShopSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  const nextName = parsed.data.name ?? shop.name;
  const nextDesc = parsed.data.description ?? shop.description;
  const nextActive =
    typeof parsed.data.is_active === 'boolean' ? (parsed.data.is_active ? 1 : 0) : shop.is_active;

  await c.env.DB.prepare(
    'UPDATE shops SET name = ?, description = ?, is_active = ? WHERE id = ?',
  )
    .bind(nextName, nextDesc, nextActive, shop.id)
    .run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'shop_update',
    targetId: shop.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { name: nextName, is_active: nextActive },
  });

  return c.json({
    ok: true,
    data: sanitizeShopForApi({
      ...shop,
      name: nextName,
      description: nextDesc,
      is_active: nextActive,
    }),
  });
});

shopRoutes.delete('/api/shops/:id', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  await c.env.DB.prepare('DELETE FROM shops WHERE id = ?').bind(shop.id).run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'shop_delete',
    targetId: shop.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { name: shop.name },
  });

  return c.json({ ok: true });
});

const keyTargetSchema = z.object({
  target: z.enum(['ingest', 'sepay', 'casso']),
});

shopRoutes.post('/api/shops/:id/keys/reveal', async (c) => {
  const user = c.get('user')!;
  const rl = await checkRateLimit(
    c.env.DB,
    `reveal:${user.id}`,
    RATE_LIMITS.revealKey.limit,
    RATE_LIMITS.revealKey.windowMs,
  );
  if (!rl.allowed) {
    return c.json({ ok: false, error: 'Bạn đã xem khóa quá nhiều lần, vui lòng chờ ít phút' }, 429);
  }

  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = keyTargetSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Loại khóa không hợp lệ' }, 400);
  }

  const target = parsed.data.target;
  const value =
    target === 'ingest'
      ? shop.ingest_api_key
      : target === 'sepay'
        ? shop.sepay_api_key
        : shop.casso_secret;

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'key_reveal',
    targetId: target,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });

  return c.json({ ok: true, data: { target, value: value ?? '' } });
});

shopRoutes.post('/api/shops/:id/keys/rotate', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = keyTargetSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Loại khóa không hợp lệ' }, 400);
  }

  const target = parsed.data.target;
  let newVal = '';
  if (target === 'ingest') {
    newVal = `btv_${randomHex(24)}`;
    await c.env.DB.prepare('UPDATE shops SET ingest_api_key = ? WHERE id = ?')
      .bind(newVal, shop.id)
      .run();
  } else if (target === 'sepay') {
    newVal = `sp_${randomHex(20)}`;
    await c.env.DB.prepare('UPDATE shops SET sepay_api_key = ? WHERE id = ?')
      .bind(newVal, shop.id)
      .run();
  } else {
    newVal = `cs_${randomHex(20)}`;
    await c.env.DB.prepare('UPDATE shops SET casso_secret = ? WHERE id = ?')
      .bind(newVal, shop.id)
      .run();
  }

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'key_rotate',
    targetId: target,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });

  return c.json({
    ok: true,
    data: { target, value: newVal, masked: maskSecret(newVal) },
  });
});

const createBotSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên Bot').max(80),
  bot_token: z.string().trim().min(8, 'Bot Token không hợp lệ').max(300),
});

shopRoutes.post('/api/shops/:id/bots', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM zalo_bots WHERE shop_id = ?')
    .bind(shop.id)
    .first<{ total: number }>();
  if (Number(countRow?.total ?? 0) >= MAX_BOTS_PER_SHOP) {
    return c.json({ ok: false, error: `Tối đa ${MAX_BOTS_PER_SHOP} Bot mỗi cửa hàng` }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = createBotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  const botId = randomId('bot');
  const webhookSecret = randomHex(20);
  const tokenEncrypted = await encryptSecret(parsed.data.bot_token, getEncryptionKey(c.env));
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO zalo_bots (id, shop_id, name, token_encrypted, webhook_secret, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
  )
    .bind(botId, shop.id, parsed.data.name, tokenEncrypted, webhookSecret, nowIso)
    .run();

  const origin = getRequestOrigin(c);
  const webhookUrl = `${origin}/api/webhooks/zalo/${botId}`;
  let webhookStatus = 'Đã lưu Bot. Khi deploy domain HTTPS, bấm "Kích hoạt Webhook".';
  if (isPublicHttpsOrigin(origin)) {
    const res = await setZaloWebhook(parsed.data.bot_token, webhookUrl, webhookSecret);
    webhookStatus = res.ok
      ? 'Đã lưu Bot và tự động kích hoạt Zalo Webhook thành công.'
      : `Đã lưu Bot. Tự động kích hoạt webhook chưa thành công (${res.status}).`;
  }

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'bot_create',
    targetId: botId,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { name: parsed.data.name },
  });

  return c.json(
    {
      ok: true,
      data: {
        bot: {
          id: botId,
          shop_id: shop.id,
          name: parsed.data.name,
          is_active: 1,
          created_at: nowIso,
          webhook_url: webhookUrl,
        },
        webhookStatus,
      },
    },
    201,
  );
});

const updateBotSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  is_active: z.boolean().optional(),
});

shopRoutes.patch('/api/shops/:id/bots/:botId', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const bot = await c.env.DB.prepare(
    'SELECT id, shop_id, name, is_active, created_at FROM zalo_bots WHERE id = ? AND shop_id = ? LIMIT 1',
  )
    .bind(c.req.param('botId'), shop.id)
    .first<Pick<ZaloBot, 'id' | 'shop_id' | 'name' | 'is_active' | 'created_at'>>();
  if (!bot) {
    return c.json({ ok: false, error: 'Không tìm thấy Bot' }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = updateBotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Dữ liệu không hợp lệ' }, 400);
  }

  const nextName = parsed.data.name ?? bot.name;
  const nextActive =
    typeof parsed.data.is_active === 'boolean' ? (parsed.data.is_active ? 1 : 0) : bot.is_active;

  await c.env.DB.prepare('UPDATE zalo_bots SET name = ?, is_active = ? WHERE id = ?')
    .bind(nextName, nextActive, bot.id)
    .run();

  return c.json({ ok: true, data: { ...bot, name: nextName, is_active: nextActive } });
});

shopRoutes.post('/api/shops/:id/bots/:botId/webhook', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const bot = await c.env.DB.prepare('SELECT * FROM zalo_bots WHERE id = ? AND shop_id = ? LIMIT 1')
    .bind(c.req.param('botId'), shop.id)
    .first<ZaloBot>();
  if (!bot) {
    return c.json({ ok: false, error: 'Không tìm thấy Bot' }, 404);
  }

  const origin = getRequestOrigin(c);
  if (!isPublicHttpsOrigin(origin)) {
    return c.json(
      {
        ok: false,
        error: 'Zalo yêu cầu Webhook URL HTTPS công khai (không thể kích hoạt từ localhost)',
      },
      400,
    );
  }

  const botToken = await decryptSecret(bot.token_encrypted, getEncryptionKey(c.env));
  const webhookUrl = `${origin}/api/webhooks/zalo/${bot.id}`;
  const res = await setZaloWebhook(botToken, webhookUrl, bot.webhook_secret);
  if (!res.ok) {
    return c.json({ ok: false, error: `Lỗi Zalo API (${res.status}): ${res.body}` }, 502);
  }
  return c.json({
    ok: true,
    data: { message: `Đã kích hoạt Zalo Webhook thành công (${webhookUrl})` },
  });
});

shopRoutes.delete('/api/shops/:id/bots/:botId', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }
  await c.env.DB.prepare('DELETE FROM zalo_bots WHERE id = ? AND shop_id = ?')
    .bind(c.req.param('botId'), shop.id)
    .run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'bot_delete',
    targetId: c.req.param('botId'),
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });
  return c.json({ ok: true });
});

const createGroupSchema = z.object({
  bot_id: z.string().trim().min(1, 'Vui lòng chọn Bot'),
  name: z.string().trim().min(1, 'Vui lòng nhập tên nhóm').max(80),
  chat_id: z.string().trim().max(120).optional(),
  notify_in: z.boolean().default(true),
  notify_out: z.boolean().default(false),
  show_balance: z.boolean().default(false),
  account_filter: z.string().trim().max(40).optional().nullable(),
  va_filter: z.string().trim().max(60).optional().nullable(),
});

shopRoutes.post('/api/shops/:id/groups', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM zalo_groups WHERE shop_id = ?')
    .bind(shop.id)
    .first<{ total: number }>();
  if (Number(countRow?.total ?? 0) >= MAX_GROUPS_PER_SHOP) {
    return c.json({ ok: false, error: `Tối đa ${MAX_GROUPS_PER_SHOP} nhóm mỗi cửa hàng` }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  const bot = await c.env.DB.prepare('SELECT id FROM zalo_bots WHERE id = ? AND shop_id = ? LIMIT 1')
    .bind(parsed.data.bot_id, shop.id)
    .first<{ id: string }>();
  if (!bot) {
    return c.json({ ok: false, error: 'Bot không hợp lệ' }, 400);
  }

  const groupId = randomId('grp');
  const manualChatId = parsed.data.chat_id?.trim() || null;
  const linkCode = manualChatId ? null : generateLinkCode();
  const expiresAt = manualChatId ? null : new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO zalo_groups (
      id, shop_id, bot_id, chat_id, name, link_code, link_code_expires_at,
      notify_in, notify_out, show_balance, account_filter, va_filter, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  )
    .bind(
      groupId,
      shop.id,
      parsed.data.bot_id,
      manualChatId,
      parsed.data.name,
      linkCode,
      expiresAt,
      parsed.data.notify_in ? 1 : 0,
      parsed.data.notify_out ? 1 : 0,
      parsed.data.show_balance ? 1 : 0,
      parsed.data.account_filter?.trim() || null,
      parsed.data.va_filter?.trim() || null,
      nowIso,
    )
    .run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'group_create',
    targetId: groupId,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { name: parsed.data.name },
  });

  return c.json(
    {
      ok: true,
      data: {
        id: groupId,
        shop_id: shop.id,
        bot_id: parsed.data.bot_id,
        chat_id: manualChatId,
        name: parsed.data.name,
        link_code: linkCode,
        link_code_expires_at: expiresAt,
        notify_in: parsed.data.notify_in ? 1 : 0,
        notify_out: parsed.data.notify_out ? 1 : 0,
        show_balance: parsed.data.show_balance ? 1 : 0,
        account_filter: parsed.data.account_filter?.trim() || null,
        va_filter: parsed.data.va_filter?.trim() || null,
        is_active: 1,
        created_at: nowIso,
      },
    },
    201,
  );
});

const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  chat_id: z.string().trim().max(120).nullable().optional(),
  notify_in: z.boolean().optional(),
  notify_out: z.boolean().optional(),
  show_balance: z.boolean().optional(),
  account_filter: z.string().trim().max(40).nullable().optional(),
  va_filter: z.string().trim().max(60).nullable().optional(),
  is_active: z.boolean().optional(),
});

shopRoutes.patch('/api/shops/:id/groups/:groupId', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const group = await c.env.DB.prepare('SELECT * FROM zalo_groups WHERE id = ? AND shop_id = ? LIMIT 1')
    .bind(c.req.param('groupId'), shop.id)
    .first<{
      id: string;
      name: string;
      chat_id: string | null;
      link_code: string | null;
      link_code_expires_at: string | null;
      notify_in: number;
      notify_out: number;
      show_balance: number;
      account_filter: string | null;
      va_filter: string | null;
      is_active: number;
    }>();
  if (!group) {
    return c.json({ ok: false, error: 'Không tìm thấy nhóm' }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = updateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Dữ liệu không hợp lệ' }, 400);
  }

  const nextName = parsed.data.name ?? group.name;
  const hasChatIdUpdate = parsed.data.chat_id !== undefined;
  const nextChatId = hasChatIdUpdate ? parsed.data.chat_id?.trim() || null : group.chat_id;
  const nextLinkCode = hasChatIdUpdate && nextChatId ? null : group.link_code;
  const nextLinkExpires = hasChatIdUpdate && nextChatId ? null : group.link_code_expires_at;
  const nextIn = typeof parsed.data.notify_in === 'boolean' ? (parsed.data.notify_in ? 1 : 0) : group.notify_in;
  const nextOut = typeof parsed.data.notify_out === 'boolean' ? (parsed.data.notify_out ? 1 : 0) : group.notify_out;
  const nextBal = typeof parsed.data.show_balance === 'boolean' ? (parsed.data.show_balance ? 1 : 0) : group.show_balance;
  const nextAcc =
    parsed.data.account_filter !== undefined ? parsed.data.account_filter?.trim() || null : group.account_filter;
  const nextVa =
    parsed.data.va_filter !== undefined ? parsed.data.va_filter?.trim() || null : group.va_filter;
  const nextActive = typeof parsed.data.is_active === 'boolean' ? (parsed.data.is_active ? 1 : 0) : group.is_active;

  await c.env.DB.prepare(
    `UPDATE zalo_groups
     SET name = ?, chat_id = ?, link_code = ?, link_code_expires_at = ?,
         notify_in = ?, notify_out = ?, show_balance = ?, account_filter = ?, va_filter = ?, is_active = ?
     WHERE id = ? AND shop_id = ?`,
  )
    .bind(
      nextName,
      nextChatId,
      nextLinkCode,
      nextLinkExpires,
      nextIn,
      nextOut,
      nextBal,
      nextAcc,
      nextVa,
      nextActive,
      group.id,
      shop.id,
    )
    .run();

  return c.json({ ok: true });
});

shopRoutes.post('/api/shops/:id/groups/:groupId/relink', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const linkCode = generateLinkCode();
  const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();
  await c.env.DB.prepare(
    `UPDATE zalo_groups
     SET link_code = ?, link_code_expires_at = ?, chat_id = NULL
     WHERE id = ? AND shop_id = ?`,
  )
    .bind(linkCode, expiresAt, c.req.param('groupId'), shop.id)
    .run();

  return c.json({ ok: true, data: { link_code: linkCode, link_code_expires_at: expiresAt } });
});

shopRoutes.post('/api/shops/:id/groups/:groupId/test', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const row = await c.env.DB.prepare(
    `SELECT g.chat_id AS chat_id, g.name AS group_name, b.token_encrypted AS token_encrypted
     FROM zalo_groups g
     JOIN zalo_bots b ON b.id = g.bot_id
     WHERE g.id = ? AND g.shop_id = ?
     LIMIT 1`,
  )
    .bind(c.req.param('groupId'), shop.id)
    .first<{ chat_id: string | null; group_name: string; token_encrypted: string }>();

  if (!row || !row.chat_id) {
    return c.json({ ok: false, error: 'Nhóm chưa liên kết Chat ID' }, 400);
  }

  const botToken = await decryptSecret(row.token_encrypted, getEncryptionKey(c.env));
  const res = await sendZaloMessage(
    botToken,
    row.chat_id,
    `Tin nhắn thử nghiệm từ 3DO Money (${shop.name} - ${row.group_name})`,
  );
  if (!res.ok) {
    return c.json({ ok: false, error: `Gửi thử thất bại (${res.status}): ${res.body}` }, 502);
  }
  return c.json({ ok: true, data: { message: 'Đã gửi tin thử nghiệm vào nhóm Zalo!' } });
});

shopRoutes.delete('/api/shops/:id/groups/:groupId', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }
  await c.env.DB.prepare('DELETE FROM zalo_groups WHERE id = ? AND shop_id = ?')
    .bind(c.req.param('groupId'), shop.id)
    .run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    shopId: shop.id,
    action: 'group_delete',
    targetId: c.req.param('groupId'),
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });
  return c.json({ ok: true });
});

const vaSchema = z.object({
  va_code: z.string().trim().min(1, 'Vui lòng nhập mã VA').max(40),
  label: z.string().trim().min(1, 'Vui lòng nhập tên gợi nhớ').max(80),
});

shopRoutes.post('/api/shops/:id/va', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM va_aliases WHERE shop_id = ?')
    .bind(shop.id)
    .first<{ total: number }>();
  if (Number(countRow?.total ?? 0) >= MAX_VA_PER_SHOP) {
    return c.json({ ok: false, error: `Tối đa ${MAX_VA_PER_SHOP} nhãn VA mỗi cửa hàng` }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }
  const parsed = vaSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO va_aliases (id, shop_id, va_code, label, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(shop_id, va_code) DO UPDATE SET label = excluded.label`,
  )
    .bind(randomId('va'), shop.id, parsed.data.va_code, parsed.data.label, new Date().toISOString())
    .run();

  return c.json({ ok: true });
});

shopRoutes.delete('/api/shops/:id/va/:vaId', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }
  await c.env.DB.prepare('DELETE FROM va_aliases WHERE id = ? AND shop_id = ?')
    .bind(c.req.param('vaId'), shop.id)
    .run();
  return c.json({ ok: true });
});

shopRoutes.get('/api/shops/:id/transactions', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const { page, pageSize, offset } = clampPagination(c.req.query('page'), c.req.query('pageSize'));
  const direction = c.req.query('direction')?.trim();
  const source = c.req.query('source')?.trim();
  const q = c.req.query('q')?.trim();

  const where: string[] = ['shop_id = ?'];
  const params: unknown[] = [shop.id];

  if (direction === 'in' || direction === 'out') {
    where.push('direction = ?');
    params.push(direction);
  }
  if (source) {
    where.push('source = ?');
    params.push(source);
  }
  if (q) {
    where.push('(content LIKE ? OR bank_name LIKE ? OR account_number LIKE ? OR va_label LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const whereSql = where.join(' AND ');
  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS total FROM transactions WHERE ${whereSql}`)
    .bind(...params)
    .first<{ total: number }>();

  const { results: txRows } = await c.env.DB.prepare(
    `SELECT * FROM transactions WHERE ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
  )
    .bind(...params, pageSize, offset)
    .all<Transaction>();

  const txIds = txRows.map((t) => t.id);
  const deliveriesByTx = new Map<string, (Delivery & { group_name?: string })[]>();
  if (txIds.length > 0) {
    const placeholders = txIds.map(() => '?').join(',');
    const { results: delivs } = await c.env.DB.prepare(
      `SELECT d.*, g.name AS group_name
       FROM deliveries d
       LEFT JOIN zalo_groups g ON g.id = d.group_id
       WHERE d.transaction_id IN (${placeholders})`,
    )
      .bind(...txIds)
      .all<Delivery & { group_name?: string }>();
    for (const d of delivs) {
      const arr = deliveriesByTx.get(d.transaction_id) ?? [];
      arr.push(d);
      deliveriesByTx.set(d.transaction_id, arr);
    }
  }

  return c.json({
    ok: true,
    data: {
      items: txRows.map((t) => ({ ...t, deliveries: deliveriesByTx.get(t.id) ?? [] })),
      total: Number(countRow?.total ?? 0),
      page,
      pageSize,
    },
  });
});

shopRoutes.get('/api/shops/:id/raw-logs', async (c) => {
  const user = c.get('user')!;
  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  const { page, pageSize, offset } = clampPagination(c.req.query('page'), c.req.query('pageSize'));
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM raw_logs WHERE shop_id = ?')
    .bind(shop.id)
    .first<{ total: number }>();

  const { results } = await c.env.DB.prepare(
    'SELECT * FROM raw_logs WHERE shop_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
  )
    .bind(shop.id, pageSize, offset)
    .all<RawLog>();

  return c.json({
    ok: true,
    data: {
      items: results,
      total: Number(countRow?.total ?? 0),
      page,
      pageSize,
    },
  });
});

const testIngestSchema = z.object({
  app: z.string().max(100).optional(),
  title: z.string().max(200).optional(),
  body: z.string().min(1).max(4000),
  dry_run: z.boolean().optional(),
});

shopRoutes.post('/api/shops/:id/test-ingest', async (c) => {
  const user = c.get('user')!;
  const rl = await checkRateLimit(
    c.env.DB,
    `test:${user.id}`,
    RATE_LIMITS.testIngest.limit,
    RATE_LIMITS.testIngest.windowMs,
  );
  if (!rl.allowed) {
    return c.json({ ok: false, error: 'Chạy thử quá nhanh, vui lòng thử lại sau' }, 429);
  }

  const shop = await findOwnedShop(c.env.DB, c.req.param('id'), user.id);
  if (!shop) {
    return c.json({ ok: false, error: 'Không tìm thấy cửa hàng' }, 404);
  }

  let bodyJson: unknown;
  try {
    bodyJson = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = testIngestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Dữ liệu thử nghiệm không hợp lệ' }, 400);
  }

  const repo = createD1ProcessorRepo(c.env.DB);
  const result = await handleRawNotificationIngest(
    { repo, encryptionKey: getEncryptionKey(c.env) },
    {
      shopId: shop.id,
      source: 'test',
      raw: {
        app: parsed.data.app,
        title: parsed.data.title,
        body: parsed.data.body,
      },
      dryRun: parsed.data.dry_run ?? true,
    },
  );

  return c.json({
    ok: true,
    data: {
      status: result.status,
      parsed: result.parsed,
      messagePreview: result.messagePreview,
      deliveries: result.deliveries,
    },
  });
});
