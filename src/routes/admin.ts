import { Hono } from 'hono';
import { z } from 'zod';
import { deleteAllUserSessions, requireAdminApi } from '../lib/auth';
import { getClientIp, recordAuditLog } from '../lib/security';
import { buildAdminAnalytics } from '../services/admin-analytics';
import { vnDateToUtcRange } from '../services/analytics';
import {
  getSystemSetting,
  IOS_SHORTCUT_URL_KEY,
  isValidIcloudShortcutUrl,
  setSystemSetting,
} from '../services/settings';
import type { AppEnv, User } from '../types';

const systemSettingsSchema = z.object({
  ios_shortcut_icloud_url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || isValidIcloudShortcutUrl(v), {
      message: 'Liên kết phải có dạng https://www.icloud.com/shortcuts/<mã>',
    }),
});

const updateStatusSchema = z
  .object({
    status: z.enum(['active', 'locked', 'cancelled']),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (d) => d.status === 'active' || (typeof d.reason === 'string' && d.reason.trim().length >= 3),
    {
      message: 'Vui lòng nhập lý do tối thiểu 3 ký tự khi khóa hoặc hủy tài khoản',
      path: ['reason'],
    },
  );

const updateUserSchema = z
  .object({
    plan: z.enum(['trial', 'standard', 'enterprise']).optional(),
    role: z.enum(['user', 'admin']).optional(),
  })
  .refine((d) => d.plan !== undefined || d.role !== undefined, {
    message: 'Vui lòng chọn ít nhất một thông tin cần cập nhật',
  });

function getDefaultThirtyDayFrom(): string {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const start = new Date(
    Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate() - 29),
  );
  const y = start.getUTCFullYear();
  const m = String(start.getUTCMonth() + 1).padStart(2, '0');
  const d = String(start.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('/api/admin/*', requireAdminApi);

adminRoutes.get('/api/admin/overview', async (c) => {
  const fromParam = c.req.query('from') || getDefaultThirtyDayFrom();
  const toParam = c.req.query('to') || undefined;
  const range = vnDateToUtcRange(fromParam, toParam);

  const [
    usersRes,
    shopsRes,
    botCountRow,
    groupsRes,
    txInRangeRes,
    allTimeTxRow,
    deliveriesRes,
  ] = await Promise.all([
    c.env.DB.prepare(
      'SELECT id, email, name, business_name, plan, role, status, created_at FROM users',
    ).all<{
      id: string;
      email: string;
      name: string;
      business_name: string;
      plan: string;
      role: string;
      status: string;
      created_at: string;
    }>(),
    c.env.DB.prepare('SELECT id, user_id, is_active FROM shops').all<{
      id: string;
      user_id: string;
      is_active: number;
    }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM zalo_bots').first<{ cnt: number }>(),
    c.env.DB.prepare('SELECT id, shop_id, chat_id, is_active FROM zalo_groups').all<{
      id: string;
      shop_id: string;
      chat_id: string | null;
      is_active: number;
    }>(),
    c.env.DB.prepare(
      `SELECT shop_id, source, direction, amount, occurred_at
       FROM transactions
       WHERE occurred_at >= ? AND occurred_at <= ?`,
    )
      .bind(range.fromUtcIso, range.toUtcIso)
      .all<{
        shop_id: string;
        source: string;
        direction: 'in' | 'out';
        amount: number;
        occurred_at: string;
      }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(amount), 0) AS total_in FROM transactions WHERE direction = 'in'",
    ).first<{ total_in: number }>(),
    c.env.DB.prepare(
      'SELECT status, COUNT(*) AS cnt FROM deliveries GROUP BY status',
    ).all<{ status: string; cnt: number }>(),
  ]);

  const data = buildAdminAnalytics({
    from: range.from,
    to: range.to,
    users: usersRes.results,
    shops: shopsRes.results,
    botCount: Number(botCountRow?.cnt ?? 0),
    groups: groupsRes.results,
    transactionsInRange: txInRangeRes.results,
    totalAllTimeInAmount: Number(allTimeTxRow?.total_in ?? 0),
    deliveryCounts: deliveriesRes.results.map((r) => ({
      status: r.status,
      cnt: Number(r.cnt ?? 0),
    })),
  });

  return c.json({ ok: true, data });
});

adminRoutes.get('/api/admin/users', async (c) => {
  const search = (c.req.query('search') ?? '').trim().toLowerCase();
  const status = (c.req.query('status') ?? 'all').trim();
  const plan = (c.req.query('plan') ?? 'all').trim();
  const role = (c.req.query('role') ?? 'all').trim();
  const from = (c.req.query('from') ?? '').trim();
  const to = (c.req.query('to') ?? '').trim();
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '20', 10) || 20),
  );

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      '(LOWER(u.email) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.phone) LIKE ? OR LOWER(u.business_name) LIKE ?)',
    );
    params.push(like, like, like, like);
  }
  if (status === 'active' || status === 'locked' || status === 'cancelled') {
    conditions.push('u.status = ?');
    params.push(status);
  }
  if (plan === 'trial' || plan === 'standard' || plan === 'enterprise') {
    conditions.push('u.plan = ?');
    params.push(plan);
  }
  if (role === 'user' || role === 'admin') {
    conditions.push('u.role = ?');
    params.push(role);
  }
  if (from || to) {
    const range = vnDateToUtcRange(from || '2020-01-01', to || undefined);
    conditions.push('u.created_at >= ? AND u.created_at <= ?');
    params.push(range.fromUtcIso, range.toUtcIso);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM users u ${whereSql}`,
  )
    .bind(...params)
    .first<{ cnt: number }>();

  const rowsRes = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.business_name, u.plan, u.trial_ends_at,
            u.role, u.status, u.status_reason, u.status_updated_at, u.last_login_at, u.created_at
     FROM users u
     ${whereSql}
     ORDER BY u.created_at DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, pageSize, offset)
    .all<{
      id: string;
      email: string;
      name: string;
      phone: string;
      business_name: string;
      plan: string;
      trial_ends_at: string | null;
      role: string;
      status: string;
      status_reason: string | null;
      status_updated_at: string | null;
      last_login_at: string | null;
      created_at: string;
    }>();

  const users = rowsRes.results;
  const userIds = users.map((u) => u.id);

  const shopAgg = new Map<string, number>();
  const linkedGroupAgg = new Map<string, number>();
  const txAgg = new Map<string, { count: number; amount: number }>();

  if (userIds.length > 0) {
    const placeholders = userIds.map(() => '?').join(', ');
    const [shopsRes, groupsRes, txRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT id, user_id FROM shops WHERE user_id IN (${placeholders})`,
      )
        .bind(...userIds)
        .all<{ id: string; user_id: string }>(),
      c.env.DB.prepare(
        `SELECT s.user_id AS owner_id, COUNT(*) AS cnt
         FROM zalo_groups g
         JOIN shops s ON s.id = g.shop_id
         WHERE s.user_id IN (${placeholders}) AND g.chat_id IS NOT NULL AND g.chat_id != ''
         GROUP BY s.user_id`,
      )
        .bind(...userIds)
        .all<{ owner_id: string; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT s.user_id AS owner_id, COUNT(*) AS tx_count, COALESCE(SUM(t.amount), 0) AS tx_amount
         FROM transactions t
         JOIN shops s ON s.id = t.shop_id
         WHERE s.user_id IN (${placeholders}) AND t.direction = 'in'
         GROUP BY s.user_id`,
      )
        .bind(...userIds)
        .all<{ owner_id: string; tx_count: number; tx_amount: number }>(),
    ]);

    for (const s of shopsRes.results) {
      shopAgg.set(s.user_id, (shopAgg.get(s.user_id) ?? 0) + 1);
    }
    for (const g of groupsRes.results) {
      linkedGroupAgg.set(g.owner_id, Number(g.cnt ?? 0));
    }
    for (const t of txRes.results) {
      txAgg.set(t.owner_id, {
        count: Number(t.tx_count ?? 0),
        amount: Number(t.tx_amount ?? 0),
      });
    }
  }

  const items = users.map((u) => {
    const tx = txAgg.get(u.id) ?? { count: 0, amount: 0 };
    return {
      ...u,
      shop_count: shopAgg.get(u.id) ?? 0,
      linked_group_count: linkedGroupAgg.get(u.id) ?? 0,
      tx_in_count: tx.count,
      tx_in_amount: tx.amount,
    };
  });

  return c.json({
    ok: true,
    data: {
      items,
      total: Number(countRow?.cnt ?? 0),
      page,
      pageSize,
    },
  });
});

adminRoutes.get('/api/admin/users/:id', async (c) => {
  const targetId = c.req.param('id');
  const user = await c.env.DB.prepare(
    `SELECT id, email, name, phone, business_name, plan, trial_ends_at,
            role, status, status_reason, status_updated_at, last_login_at, created_at
     FROM users WHERE id = ? LIMIT 1`,
  )
    .bind(targetId)
    .first<Omit<User, 'password_hash'>>();

  if (!user) {
    return c.json({ ok: false, error: 'Không tìm thấy người dùng', code: 'NOT_FOUND' }, 404);
  }

  const [shopsRes, botsRes, groupsRes, txRes, auditRes] = await Promise.all([
    c.env.DB.prepare(
      'SELECT id, name, description, is_active, created_at FROM shops WHERE user_id = ? ORDER BY created_at DESC',
    )
      .bind(targetId)
      .all<{
        id: string;
        name: string;
        description: string;
        is_active: number;
        created_at: string;
      }>(),
    c.env.DB.prepare(
      `SELECT b.shop_id AS shop_id, COUNT(*) AS cnt
       FROM zalo_bots b
       JOIN shops s ON s.id = b.shop_id
       WHERE s.user_id = ?
       GROUP BY b.shop_id`,
    )
      .bind(targetId)
      .all<{ shop_id: string; cnt: number }>(),
    c.env.DB.prepare(
      `SELECT g.shop_id AS shop_id, COUNT(*) AS cnt
       FROM zalo_groups g
       JOIN shops s ON s.id = g.shop_id
       WHERE s.user_id = ?
       GROUP BY g.shop_id`,
    )
      .bind(targetId)
      .all<{ shop_id: string; cnt: number }>(),
    c.env.DB.prepare(
      `SELECT t.shop_id AS shop_id, COUNT(*) AS tx_count,
              COALESCE(SUM(CASE WHEN t.direction = 'in' THEN t.amount ELSE 0 END), 0) AS in_amount
       FROM transactions t
       JOIN shops s ON s.id = t.shop_id
       WHERE s.user_id = ?
       GROUP BY t.shop_id`,
    )
      .bind(targetId)
      .all<{ shop_id: string; tx_count: number; in_amount: number }>(),
    c.env.DB.prepare(
      `SELECT id, user_id, shop_id, action, target_id, ip, user_agent, metadata_json, created_at
       FROM audit_logs
       WHERE user_id = ? OR target_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    )
      .bind(targetId, targetId)
      .all<{
        id: string;
        user_id: string | null;
        shop_id: string | null;
        action: string;
        target_id: string | null;
        ip: string | null;
        user_agent: string | null;
        metadata_json: string | null;
        created_at: string;
      }>(),
  ]);

  const botMap = new Map(botsRes.results.map((r) => [r.shop_id, Number(r.cnt ?? 0)]));
  const groupMap = new Map(groupsRes.results.map((r) => [r.shop_id, Number(r.cnt ?? 0)]));
  const txMap = new Map(
    txRes.results.map((r) => [
      r.shop_id,
      { txCount: Number(r.tx_count ?? 0), inAmount: Number(r.in_amount ?? 0) },
    ]),
  );

  const shops = shopsRes.results.map((s) => {
    const tx = txMap.get(s.id) ?? { txCount: 0, inAmount: 0 };
    return {
      ...s,
      bot_count: botMap.get(s.id) ?? 0,
      group_count: groupMap.get(s.id) ?? 0,
      tx_count: tx.txCount,
      in_amount: tx.inAmount,
    };
  });

  return c.json({
    ok: true,
    data: {
      user,
      shops,
      auditLogs: auditRes.results,
    },
  });
});

adminRoutes.patch('/api/admin/users/:id/status', async (c) => {
  const admin = c.get('user')!;
  const targetId = c.req.param('id');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = updateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' },
      400,
    );
  }

  const target = await c.env.DB.prepare(
    'SELECT id, email, role, status FROM users WHERE id = ? LIMIT 1',
  )
    .bind(targetId)
    .first<{ id: string; email: string; role: string; status: string }>();

  if (!target) {
    return c.json({ ok: false, error: 'Không tìm thấy người dùng', code: 'NOT_FOUND' }, 404);
  }

  const nextStatus = parsed.data.status;
  if (nextStatus !== 'active' && target.id === admin.id) {
    return c.json({ ok: false, error: 'Không thể tự khóa hoặc tự hủy tài khoản của chính mình' }, 400);
  }

  if (nextStatus !== 'active' && target.role === 'admin' && target.status === 'active') {
    const activeAdmins = await c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active'",
    ).first<{ cnt: number }>();
    if (Number(activeAdmins?.cnt ?? 0) <= 1) {
      return c.json(
        { ok: false, error: 'Không thể khóa hoặc hủy tài khoản quản trị viên hoạt động cuối cùng' },
        400,
      );
    }
  }

  const nowIso = new Date().toISOString();
  const reason = nextStatus === 'active' ? null : (parsed.data.reason?.trim() ?? null);

  await c.env.DB.prepare(
    'UPDATE users SET status = ?, status_reason = ?, status_updated_at = ? WHERE id = ?',
  )
    .bind(nextStatus, reason, nowIso, target.id)
    .run();

  if (nextStatus !== 'active') {
    await deleteAllUserSessions(c.env.DB, target.id);
  }

  const action =
    nextStatus === 'locked'
      ? 'admin_user_lock'
      : nextStatus === 'cancelled'
        ? 'admin_user_cancel'
        : target.status === 'cancelled'
          ? 'admin_user_restore'
          : 'admin_user_unlock';

  await recordAuditLog(c.env.DB, {
    userId: admin.id,
    action,
    targetId: target.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { email: target.email, previousStatus: target.status, nextStatus, reason },
  });

  return c.json({
    ok: true,
    data: { id: target.id, status: nextStatus, status_reason: reason, status_updated_at: nowIso },
  });
});

adminRoutes.patch('/api/admin/users/:id', async (c) => {
  const admin = c.get('user')!;
  const targetId = c.req.param('id');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' },
      400,
    );
  }

  const target = await c.env.DB.prepare(
    'SELECT id, email, plan, role, status FROM users WHERE id = ? LIMIT 1',
  )
    .bind(targetId)
    .first<{ id: string; email: string; plan: string; role: string; status: string }>();

  if (!target) {
    return c.json({ ok: false, error: 'Không tìm thấy người dùng', code: 'NOT_FOUND' }, 404);
  }

  const nextPlan = parsed.data.plan ?? target.plan;
  const nextRole = parsed.data.role ?? target.role;

  if (nextRole !== 'admin' && target.id === admin.id) {
    return c.json({ ok: false, error: 'Không thể tự hạ quyền quản trị viên của chính mình' }, 400);
  }

  if (nextRole !== 'admin' && target.role === 'admin' && target.status === 'active') {
    const activeAdmins = await c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active'",
    ).first<{ cnt: number }>();
    if (Number(activeAdmins?.cnt ?? 0) <= 1) {
      return c.json(
        { ok: false, error: 'Không thể hạ quyền quản trị viên hoạt động cuối cùng' },
        400,
      );
    }
  }

  await c.env.DB.prepare('UPDATE users SET plan = ?, role = ? WHERE id = ?')
    .bind(nextPlan, nextRole, target.id)
    .run();

  await recordAuditLog(c.env.DB, {
    userId: admin.id,
    action: 'admin_user_update',
    targetId: target.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: {
      email: target.email,
      previousPlan: target.plan,
      nextPlan,
      previousRole: target.role,
      nextRole,
    },
  });

  return c.json({
    ok: true,
    data: { id: target.id, plan: nextPlan, role: nextRole },
  });
});

adminRoutes.delete('/api/admin/users/:id', async (c) => {
  const admin = c.get('user')!;
  const targetId = c.req.param('id');

  const target = await c.env.DB.prepare(
    'SELECT id, email, role, status FROM users WHERE id = ? LIMIT 1',
  )
    .bind(targetId)
    .first<{ id: string; email: string; role: string; status: string }>();

  if (!target) {
    return c.json({ ok: false, error: 'Không tìm thấy người dùng', code: 'NOT_FOUND' }, 404);
  }

  if (target.id === admin.id) {
    return c.json({ ok: false, error: 'Không thể tự xóa tài khoản của chính mình' }, 400);
  }

  if (target.role === 'admin') {
    return c.json({ ok: false, error: 'Không thể xóa vĩnh viễn tài khoản quản trị viên' }, 400);
  }

  if (target.status !== 'cancelled') {
    return c.json(
      { ok: false, error: 'Chỉ được xóa vĩnh viễn tài khoản đã ở trạng thái Đã hủy' },
      400,
    );
  }

  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(target.id).run();

  await recordAuditLog(c.env.DB, {
    userId: admin.id,
    action: 'admin_user_delete',
    targetId: target.id,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { email: target.email },
  });

  return c.json({ ok: true });
});

adminRoutes.get('/api/admin/settings', async (c) => {
  const fromDb = await getSystemSetting(c.env.DB, IOS_SHORTCUT_URL_KEY);
  return c.json({
    ok: true,
    data: {
      ios_shortcut_icloud_url: fromDb ?? c.env.IOS_SHORTCUT_ICLOUD_URL?.trim() ?? '',
    },
  });
});

adminRoutes.put('/api/admin/settings', async (c) => {
  const admin = c.get('user')!;
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = systemSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Cấu hình không hợp lệ' },
      400,
    );
  }

  const nextUrl = parsed.data.ios_shortcut_icloud_url;
  await setSystemSetting(c.env.DB, IOS_SHORTCUT_URL_KEY, nextUrl);

  await recordAuditLog(c.env.DB, {
    userId: admin.id,
    action: 'admin_settings_update',
    targetId: IOS_SHORTCUT_URL_KEY,
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
    metadata: { hasIosShortcutUrl: Boolean(nextUrl) },
  });

  return c.json({
    ok: true,
    data: {
      ios_shortcut_icloud_url: nextUrl,
    },
  });
});
