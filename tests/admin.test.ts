import { describe, expect, it } from 'vitest';
import workerApp from '../src/index';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { buildAdminAnalytics } from '../src/services/admin-analytics';
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_ADMIN_PASSWORD,
  seedDefaultAdmin,
} from '../src/services/seeder';
import type { Env, User } from '../src/types';

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
}

function createAdminMockDb() {
  const users: User[] = [];
  const sessions: SessionRow[] = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const rateLimits = new Map<string, { count: number; reset_at: number }>();

  const db = {
    prepare(sql: string) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      let bound: unknown[] = [];

      const stmt = {
        bind(...values: unknown[]) {
          bound = values;
          return stmt;
        },
        async first<T>() {
          // Rate limits
          if (normalized.includes('FROM rate_limits WHERE key = ?')) {
            return (rateLimits.get(String(bound[0])) ?? null) as T | null;
          }
          // Users by email
          if (normalized.includes('FROM users WHERE email = ?')) {
            const email = String(bound[0]).toLowerCase();
            return (users.find((u) => u.email === email) ?? null) as T | null;
          }
          // Users by id
          if (normalized.includes('FROM users WHERE id = ?')) {
            return (users.find((u) => u.id === String(bound[0])) ?? null) as T | null;
          }
          // Session lookup join users
          if (normalized.includes('FROM sessions s JOIN users u ON u.id = s.user_id')) {
            const tokenHash = String(bound[0]);
            const nowIso = String(bound[1]);
            const s = sessions.find((x) => x.token_hash === tokenHash && x.expires_at > nowIso);
            if (!s) return null;
            const u = users.find((x) => x.id === s.user_id);
            if (!u) return null;
            return {
              id: u.id,
              email: u.email,
              name: u.name,
              phone: u.phone,
              business_name: u.business_name,
              plan: u.plan,
              trial_ends_at: u.trial_ends_at,
              role: u.role,
              status: u.status,
              status_reason: u.status_reason,
              status_updated_at: u.status_updated_at,
              last_login_at: u.last_login_at,
              created_at: u.created_at,
            } as T;
          }
          // Active admins count
          if (
            normalized.includes("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active'")
          ) {
            const cnt = users.filter((u) => u.role === 'admin' && u.status === 'active').length;
            return { cnt } as T;
          }
          // Count users
          if (normalized.startsWith('SELECT COUNT(*) AS cnt FROM users')) {
            return { cnt: users.length } as T;
          }
          if (normalized.includes('FROM zalo_bots')) {
            return { cnt: 0 } as T;
          }
          if (normalized.includes('SUM(amount), 0) AS total_in FROM transactions')) {
            return { total_in: 0 } as T;
          }
          return null;
        },
        async all<T>() {
          if (normalized.includes('FROM users u')) {
            return { results: users as unknown as T[], success: true, meta: {} };
          }
          if (normalized.includes('FROM users')) {
            return { results: users as unknown as T[], success: true, meta: {} };
          }
          return { results: [] as T[], success: true, meta: {} };
        },
        async run() {
          if (normalized.startsWith('INSERT INTO users')) {
            const email = String(bound[1]).toLowerCase();
            if (users.some((u) => u.email === email)) {
              throw new Error('UNIQUE constraint failed: users.email');
            }
            const isAdminSeed = normalized.includes("'enterprise', NULL, 'admin'");
            if (isAdminSeed) {
              users.push({
                id: String(bound[0]),
                email,
                password_hash: String(bound[2]),
                name: String(bound[3]),
                phone: String(bound[4]),
                business_name: String(bound[5]),
                plan: 'enterprise',
                trial_ends_at: null,
                role: 'admin',
                status: 'active',
                status_reason: null,
                status_updated_at: null,
                last_login_at: null,
                created_at: String(bound[6]),
              });
            } else {
              users.push({
                id: String(bound[0]),
                email,
                password_hash: String(bound[2]),
                name: String(bound[3]),
                phone: String(bound[4]),
                business_name: String(bound[5]),
                plan: 'trial',
                trial_ends_at: (bound[6] as string | null) ?? null,
                role: 'user',
                status: 'active',
                status_reason: null,
                status_updated_at: null,
                last_login_at: String(bound[7]),
                created_at: String(bound[8]),
              });
            }
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE users SET role = 'admin', status = 'active'")) {
            const u = users.find((x) => x.id === String(bound[0]));
            if (u) {
              u.role = 'admin';
              u.status = 'active';
              u.status_reason = null;
            }
            return { results: [], success: true, meta: { changes: u ? 1 : 0 } };
          }
          if (normalized.startsWith('UPDATE users SET status = ?, status_reason = ?, status_updated_at = ?')) {
            const u = users.find((x) => x.id === String(bound[3]));
            if (u) {
              u.status = bound[0] as User['status'];
              u.status_reason = (bound[1] as string | null) ?? null;
              u.status_updated_at = String(bound[2]);
            }
            return { results: [], success: true, meta: { changes: u ? 1 : 0 } };
          }
          if (normalized.startsWith('UPDATE users SET plan = ?, role = ? WHERE id = ?')) {
            const u = users.find((x) => x.id === String(bound[2]));
            if (u) {
              u.plan = String(bound[0]);
              u.role = bound[1] as User['role'];
            }
            return { results: [], success: true, meta: { changes: u ? 1 : 0 } };
          }
          if (normalized.startsWith('UPDATE users SET last_login_at = ? WHERE id = ?')) {
            const u = users.find((x) => x.id === String(bound[1]));
            if (u) u.last_login_at = String(bound[0]);
            return { results: [], success: true, meta: { changes: u ? 1 : 0 } };
          }
          if (normalized.startsWith('DELETE FROM users WHERE id = ?')) {
            const idx = users.findIndex((x) => x.id === String(bound[0]));
            if (idx >= 0) users.splice(idx, 1);
            return { results: [], success: true, meta: { changes: idx >= 0 ? 1 : 0 } };
          }
          if (normalized.startsWith('INSERT INTO sessions')) {
            sessions.push({
              id: String(bound[0]),
              user_id: String(bound[1]),
              token_hash: String(bound[2]),
              expires_at: String(bound[3]),
              created_at: String(bound[4]),
            });
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (normalized.startsWith('DELETE FROM sessions WHERE user_id = ?')) {
            for (let i = sessions.length - 1; i >= 0; i--) {
              if (sessions[i].user_id === String(bound[0])) sessions.splice(i, 1);
            }
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (normalized.startsWith('DELETE FROM sessions WHERE token_hash = ?')) {
            const idx = sessions.findIndex((x) => x.token_hash === String(bound[0]));
            if (idx >= 0) sessions.splice(idx, 1);
            return { results: [], success: true, meta: { changes: idx >= 0 ? 1 : 0 } };
          }
          if (normalized.startsWith('INSERT INTO rate_limits')) {
            rateLimits.set(String(bound[0]), {
              count: Number(bound[1]),
              reset_at: Number(bound[2]),
            });
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (normalized.startsWith('UPDATE rate_limits SET count = count + 1')) {
            const cur = rateLimits.get(String(bound[0]));
            if (cur) cur.count += 1;
            return { results: [], success: true, meta: { changes: cur ? 1 : 0 } };
          }
          if (normalized.startsWith('INSERT INTO audit_logs')) {
            auditLogs.push({ action: bound[3], target_id: bound[4] });
            return { results: [], success: true, meta: { changes: 1 } };
          }
          return { results: [], success: true, meta: { changes: 0 } };
        },
      };
      return stmt;
    },
  };

  return {
    db: db as unknown as D1Database,
    users,
    sessions,
    auditLogs,
  };
}

function makeCookieHeader(res: Response): string {
  const raw = res.headers.get('Set-Cookie') ?? '';
  return raw.split(';')[0] ?? '';
}

async function login(env: Env, email: string, password: string): Promise<Response> {
  return workerApp.request(
    'http://localhost/api/auth/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'http://localhost',
      },
      body: JSON.stringify({ email, password }),
    },
    env,
  );
}

describe('Default Admin Seeder & RBAC', () => {
  it('seeds default admin idempotently without overwriting existing password', async () => {
    const mock = createAdminMockDb();
    const env: Env = {
      DB: mock.db,
      APP_ENCRYPTION_KEY: 'test-key-at-least-16-chars',
      DISABLE_AUTO_SEED: 'true',
    };

    const first = await seedDefaultAdmin(env);
    expect(first).toEqual({ created: true, email: DEFAULT_ADMIN_EMAIL });
    expect(mock.users).toHaveLength(1);
    expect(mock.users[0].role).toBe('admin');
    expect(mock.users[0].status).toBe('active');
    expect(await verifyPassword(DEFAULT_ADMIN_PASSWORD, mock.users[0].password_hash)).toBe(true);

    // Simulate admin changing password
    const customHash = await hashPassword('ChangedPass#2026');
    mock.users[0].password_hash = customHash;

    const second = await seedDefaultAdmin(env);
    expect(second).toEqual({ created: false, email: DEFAULT_ADMIN_EMAIL });
    expect(mock.users).toHaveLength(1);
    expect(mock.users[0].password_hash).toBe(customHash);
  });

  it('protects /api/admin/* from anonymous (401) and standard users (403)', async () => {
    const mock = createAdminMockDb();
    const env: Env = {
      DB: mock.db,
      APP_ENCRYPTION_KEY: 'test-key-at-least-16-chars',
      DISABLE_AUTO_SEED: 'true',
    };

    await seedDefaultAdmin(env);
    mock.users.push({
      id: 'usr_normal',
      email: 'shop@example.com',
      password_hash: await hashPassword('ShopPass@2026'),
      name: 'Chủ shop',
      phone: '0912345678',
      business_name: 'Shop Hoa',
      plan: 'trial',
      trial_ends_at: null,
      role: 'user',
      status: 'active',
      status_reason: null,
      status_updated_at: null,
      last_login_at: null,
      created_at: '2026-12-01T00:00:00.000Z',
    });

    // Anonymous -> 401
    const anonRes = await workerApp.request('http://localhost/api/admin/overview', undefined, env);
    expect(anonRes.status).toBe(401);

    // Normal user -> 403
    const userLogin = await login(env, 'shop@example.com', 'ShopPass@2026');
    expect(userLogin.status).toBe(200);
    const userCookie = makeCookieHeader(userLogin);

    const userAdminRes = await workerApp.request(
      'http://localhost/api/admin/overview',
      { headers: { Cookie: userCookie } },
      env,
    );
    expect(userAdminRes.status).toBe(403);

    // Admin -> 200
    const adminLogin = await login(env, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD);
    expect(adminLogin.status).toBe(200);
    const adminCookie = makeCookieHeader(adminLogin);

    const adminRes = await workerApp.request(
      'http://localhost/api/admin/overview',
      { headers: { Cookie: adminCookie } },
      env,
    );
    expect(adminRes.status).toBe(200);
    const body = await adminRes.json<{ ok: boolean; data: { summary: { totalUsers: number } } }>();
    expect(body.ok).toBe(true);
    expect(body.data.summary.totalUsers).toBe(2);
  });

  it('revokes sessions and blocks login when locked or cancelled, and protects self/last admin', async () => {
    const mock = createAdminMockDb();
    const env: Env = {
      DB: mock.db,
      APP_ENCRYPTION_KEY: 'test-key-at-least-16-chars',
      DISABLE_AUTO_SEED: 'true',
    };

    await seedDefaultAdmin(env);
    const adminId = mock.users[0].id;
    mock.users.push({
      id: 'usr_target',
      email: 'target@example.com',
      password_hash: await hashPassword('TargetPass@2026'),
      name: 'Target User',
      phone: '0987654321',
      business_name: 'Cafe ABC',
      plan: 'trial',
      trial_ends_at: null,
      role: 'user',
      status: 'active',
      status_reason: null,
      status_updated_at: null,
      last_login_at: null,
      created_at: '2026-12-02T00:00:00.000Z',
    });

    const targetLogin = await login(env, 'target@example.com', 'TargetPass@2026');
    expect(targetLogin.status).toBe(200);
    const targetCookie = makeCookieHeader(targetLogin);

    const adminLogin = await login(env, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD);
    const adminCookie = makeCookieHeader(adminLogin);

    // Self-lock must fail (400)
    const selfLockRes = await workerApp.request(
      `http://localhost/api/admin/users/${adminId}/status`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
          'X-Requested-With': 'XMLHttpRequest',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ status: 'locked', reason: 'Thu tu khoa' }),
      },
      env,
    );
    expect(selfLockRes.status).toBe(400);

    // Lock target user
    const lockRes = await workerApp.request(
      'http://localhost/api/admin/users/usr_target/status',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
          'X-Requested-With': 'XMLHttpRequest',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ status: 'locked', reason: 'Nghi ngo truy cap bat thuong' }),
      },
      env,
    );
    expect(lockRes.status).toBe(200);

    // Existing session for target must be revoked immediately
    const meAfterLock = await workerApp.request(
      'http://localhost/api/auth/me',
      { headers: { Cookie: targetCookie } },
      env,
    );
    const meBody = await meAfterLock.json<{ data: unknown }>();
    expect(meBody.data).toBeNull();

    // Target cannot log in while locked
    const blockedLogin = await login(env, 'target@example.com', 'TargetPass@2026');
    expect(blockedLogin.status).toBe(403);
    const blockedJson = await blockedLogin.json<{ code: string; error: string }>();
    expect(blockedJson.code).toBe('ACCOUNT_LOCKED');
    expect(blockedJson.error).toContain('Nghi ngo truy cap bat thuong');

    // Cancel target user
    const cancelRes = await workerApp.request(
      'http://localhost/api/admin/users/usr_target/status',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
          'X-Requested-With': 'XMLHttpRequest',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ status: 'cancelled', reason: 'Khach hang yeu cau huy' }),
      },
      env,
    );
    expect(cancelRes.status).toBe(200);
    const cancelledLogin = await login(env, 'target@example.com', 'TargetPass@2026');
    expect(cancelledLogin.status).toBe(403);
    expect((await cancelledLogin.json<{ code: string }>()).code).toBe('ACCOUNT_CANCELLED');

    // Restore target user -> login works again
    const restoreRes = await workerApp.request(
      'http://localhost/api/admin/users/usr_target/status',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
          'X-Requested-With': 'XMLHttpRequest',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ status: 'active' }),
      },
      env,
    );
    expect(restoreRes.status).toBe(200);
    const restoredLogin = await login(env, 'target@example.com', 'TargetPass@2026');
    expect(restoredLogin.status).toBe(200);
  });
});

describe('buildAdminAnalytics', () => {
  it('computes accurate ratios, growth percentage, and zero-filled daily signups', () => {
    const res = buildAdminAnalytics({
      from: '2026-12-18',
      to: '2026-12-20',
      nowMs: Date.parse('2026-12-20T12:00:00.000Z'),
      users: [
        {
          id: 'u1',
          email: 'a@test.vn',
          name: 'A',
          business_name: 'Shop A',
          plan: 'enterprise',
          role: 'admin',
          status: 'active',
          created_at: '2026-12-16T03:00:00.000Z', // prev period
        },
        {
          id: 'u2',
          email: 'b@test.vn',
          name: 'B',
          business_name: 'Shop B',
          plan: 'trial',
          role: 'user',
          status: 'active',
          created_at: '2026-12-18T05:00:00.000Z',
        },
        {
          id: 'u3',
          email: 'c@test.vn',
          name: 'C',
          business_name: 'Shop C',
          plan: 'standard',
          role: 'user',
          status: 'locked',
          created_at: '2026-12-20T05:00:00.000Z',
        },
        {
          id: 'u4',
          email: 'd@test.vn',
          name: 'D',
          business_name: '',
          plan: 'trial',
          role: 'user',
          status: 'cancelled',
          created_at: '2026-12-20T06:00:00.000Z',
        },
      ],
      shops: [
        { id: 's1', user_id: 'u1', is_active: 1 },
        { id: 's2', user_id: 'u2', is_active: 1 },
      ],
      botCount: 2,
      groups: [
        { id: 'g1', shop_id: 's1', chat_id: 'zalo_1', is_active: 1 },
        { id: 'g2', shop_id: 's2', chat_id: null, is_active: 1 },
      ],
      transactionsInRange: [
        { shop_id: 's1', source: 'ios_shortcut', direction: 'in', amount: 100000, occurred_at: '2026-12-19T03:00:00.000Z' },
        { shop_id: 's2', source: 'android', direction: 'in', amount: 50000, occurred_at: '2026-12-20T03:00:00.000Z' },
      ],
      totalAllTimeInAmount: 500000,
      deliveryCounts: [
        { status: 'sent', cnt: 9 },
        { status: 'failed', cnt: 1 },
      ],
    });

    expect(res.summary.totalUsers).toBe(4);
    expect(res.summary.newUsersInRange).toBe(3);
    expect(res.summary.prevNewUsers).toBe(1);
    expect(res.summary.userGrowthPercent).toBe(200);
    expect(res.ratios.activeRate).toBe(50);
    expect(res.ratios.lockedRate).toBe(25);
    expect(res.ratios.cancelledRate).toBe(25);
    expect(res.ratios.churnRate).toBe(50);
    expect(res.ratios.activationRate).toBe(50);
    expect(res.ratios.zaloConnectedRate).toBe(25);
    expect(res.ratios.deliverySuccessRate).toBe(90);
    expect(res.dailySignups).toEqual([
      { date: '2026-12-18', label: '18/12', newUsers: 1, cumulativeUsers: 2 },
      { date: '2026-12-19', label: '19/12', newUsers: 0, cumulativeUsers: 2 },
      { date: '2026-12-20', label: '20/12', newUsers: 2, cumulativeUsers: 4 },
    ]);
    expect(res.topBusinesses[0].userId).toBe('u1');
    expect(res.topBusinesses[0].inAmount).toBe(100000);
  });
});
