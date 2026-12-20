import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { RATE_LIMITS } from '../config/limits';
import {
  clearSessionCookie,
  createSession,
  deleteAllUserSessions,
  deleteOtherSessions,
  deleteSession,
  DUMMY_PASSWORD_HASH,
  pruneExpiredSessions,
  requireAuthApi,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from '../lib/auth';
import { hashPassword, randomId, verifyPassword } from '../lib/crypto';
import {
  checkRateLimit,
  getClientIp,
  isPasswordContainingEmail,
  passwordSchema,
  phoneSchema,
  recordAuditLog,
} from '../lib/security';
import { ensureDefaultAdmin } from '../services/seeder';
import type { AppEnv, PublicUser, User } from '../types';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Họ và tên tối thiểu 2 ký tự').max(80),
    businessName: z.string().trim().min(2, 'Tên cửa hàng / doanh nghiệp tối thiểu 2 ký tự').max(100),
    phone: phoneSchema,
    email: z.string().trim().email('Email không hợp lệ').max(120).toLowerCase(),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu xác nhận'),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật' }),
    }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  })
  .refine((d) => !isPasswordContainingEmail(d.password, d.email), {
    message: 'Mật khẩu không được chứa tên email của bạn',
    path: ['password'],
  });

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').max(120).toLowerCase(),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Họ và tên tối thiểu 2 ký tự').max(80),
  business_name: z.string().trim().min(2, 'Tên cửa hàng / doanh nghiệp tối thiểu 2 ký tự').max(100).optional(),
  phone: phoneSchema.optional(),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    newPassword: passwordSchema,
    confirmNewPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmNewPassword'],
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại',
    path: ['newPassword'],
  });

function toPublicUser(u: User): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone ?? '',
    business_name: u.business_name ?? '',
    plan: u.plan ?? 'trial',
    trial_ends_at: u.trial_ends_at ?? null,
    role: u.role === 'admin' ? 'admin' : 'user',
    status:
      u.status === 'locked' || u.status === 'cancelled' ? u.status : 'active',
    status_reason: u.status_reason ?? null,
    status_updated_at: u.status_updated_at ?? null,
    last_login_at: u.last_login_at ?? null,
    created_at: u.created_at,
  };
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.get('/api/auth/me', (c) => {
  return c.json({ ok: true, data: c.get('user') });
});

authRoutes.post('/api/auth/register', async (c) => {
  const ip = getClientIp(c);
  const rl = await checkRateLimit(
    c.env.DB,
    `reg:${ip}`,
    RATE_LIMITS.register.limit,
    RATE_LIMITS.register.windowMs,
  );
  if (!rl.allowed) {
    return c.json(
      { ok: false, error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút', code: 'RATE_LIMITED' },
      429,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Thông tin đăng ký không hợp lệ' },
      400,
    );
  }

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
    .bind(parsed.data.email)
    .first<{ id: string }>();
  if (existing) {
    return c.json({ ok: false, error: 'Email này đã được đăng ký' }, 409);
  }

  const userId = randomId('usr');
  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date();
  const nowIso = now.toISOString();
  const trialEndsAt: string | null = null;

  await c.env.DB.prepare(
    `INSERT INTO users (
       id, email, password_hash, name, phone, business_name,
       plan, trial_ends_at, role, status, status_reason, status_updated_at, last_login_at, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'trial', ?, 'user', 'active', NULL, NULL, ?, ?)`,
  )
    .bind(
      userId,
      parsed.data.email,
      passwordHash,
      parsed.data.name,
      parsed.data.phone,
      parsed.data.businessName,
      trialEndsAt,
      nowIso,
      nowIso,
    )
    .run();

  const sessionToken = await createSession(c.env.DB, userId);
  setSessionCookie(c, sessionToken);

  await recordAuditLog(c.env.DB, {
    userId,
    action: 'register',
    ip,
    userAgent: c.req.header('User-Agent'),
    metadata: { businessName: parsed.data.businessName, plan: 'trial' },
  });

  const publicUser: PublicUser = {
    id: userId,
    email: parsed.data.email,
    name: parsed.data.name,
    phone: parsed.data.phone,
    business_name: parsed.data.businessName,
    plan: 'trial',
    trial_ends_at: trialEndsAt,
    role: 'user',
    status: 'active',
    status_reason: null,
    status_updated_at: null,
    last_login_at: nowIso,
    created_at: nowIso,
  };

  return c.json({ ok: true, data: publicUser }, 201);
});

authRoutes.post('/api/auth/login', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Thông tin đăng nhập không hợp lệ' },
      400,
    );
  }

  const ip = getClientIp(c);
  const rl = await checkRateLimit(
    c.env.DB,
    `login:${ip}:${parsed.data.email}`,
    RATE_LIMITS.login.limit,
    RATE_LIMITS.login.windowMs,
  );
  if (!rl.allowed) {
    return c.json(
      { ok: false, error: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút', code: 'RATE_LIMITED' },
      429,
    );
  }

  try {
    await ensureDefaultAdmin(c.env);
  } catch (err) {
    console.error('Auto-seed default admin failed:', err);
  }

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .bind(parsed.data.email)
    .first<User>();

  const valid = await verifyPassword(
    parsed.data.password,
    user?.password_hash ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !valid) {
    await recordAuditLog(c.env.DB, {
      userId: user?.id ?? null,
      action: 'login_failed',
      ip,
      userAgent: c.req.header('User-Agent'),
      metadata: { email: parsed.data.email },
    });
    return c.json({ ok: false, error: 'Email hoặc mật khẩu không đúng' }, 401);
  }

  const accountStatus = user.status ?? 'active';
  if (accountStatus === 'locked' || accountStatus === 'cancelled') {
    await recordAuditLog(c.env.DB, {
      userId: user.id,
      action: 'login_blocked',
      ip,
      userAgent: c.req.header('User-Agent'),
      metadata: { status: accountStatus, reason: user.status_reason ?? null },
    });
    const reasonText = user.status_reason ? ` Lý do: ${user.status_reason}` : '';
    if (accountStatus === 'locked') {
      return c.json(
        {
          ok: false,
          error: `Tài khoản của bạn đang bị tạm khóa.${reasonText} Vui lòng liên hệ bộ phận hỗ trợ 3DO TECH.`,
          code: 'ACCOUNT_LOCKED',
        },
        403,
      );
    }
    return c.json(
      {
        ok: false,
        error: `Tài khoản của bạn đã bị hủy.${reasonText} Vui lòng liên hệ bộ phận hỗ trợ 3DO TECH nếu cần khôi phục.`,
        code: 'ACCOUNT_CANCELLED',
      },
      403,
    );
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
    .bind(nowIso, user.id)
    .run();

  await pruneExpiredSessions(c.env.DB);
  const sessionToken = await createSession(c.env.DB, user.id);
  setSessionCookie(c, sessionToken);

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    action: 'login',
    ip,
    userAgent: c.req.header('User-Agent'),
  });

  return c.json({ ok: true, data: toPublicUser({ ...user, last_login_at: nowIso }) });
});

authRoutes.post('/api/auth/logout', async (c) => {
  const user = c.get('user');
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    await deleteSession(c.env.DB, rawToken);
  }
  clearSessionCookie(c);
  if (user) {
    await recordAuditLog(c.env.DB, {
      userId: user.id,
      action: 'logout',
      ip: getClientIp(c),
      userAgent: c.req.header('User-Agent'),
    });
  }
  return c.json({ ok: true });
});

authRoutes.post('/api/auth/logout-all', requireAuthApi, async (c) => {
  const user = c.get('user')!;
  await deleteAllUserSessions(c.env.DB, user.id);
  clearSessionCookie(c);
  await recordAuditLog(c.env.DB, {
    userId: user.id,
    action: 'logout_all',
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });
  return c.json({ ok: true });
});

authRoutes.patch('/api/auth/profile', requireAuthApi, async (c) => {
  const user = c.get('user')!;
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  const nextBusinessName = parsed.data.business_name ?? user.business_name;
  const nextPhone = parsed.data.phone ?? user.phone;

  await c.env.DB.prepare('UPDATE users SET name = ?, business_name = ?, phone = ? WHERE id = ?')
    .bind(parsed.data.name, nextBusinessName, nextPhone, user.id)
    .run();

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    action: 'profile_update',
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });

  return c.json({
    ok: true,
    data: {
      ...user,
      name: parsed.data.name,
      business_name: nextBusinessName,
      phone: nextPhone,
    },
  });
});

authRoutes.post('/api/auth/change-password', requireAuthApi, async (c) => {
  const user = c.get('user')!;
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'JSON không hợp lệ' }, 400);
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' }, 400);
  }

  if (isPasswordContainingEmail(parsed.data.newPassword, user.email)) {
    return c.json({ ok: false, error: 'Mật khẩu mới không được chứa tên email của bạn' }, 400);
  }

  const fullUser = await c.env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<User>();
  if (!fullUser || !(await verifyPassword(parsed.data.currentPassword, fullUser.password_hash))) {
    return c.json({ ok: false, error: 'Mật khẩu hiện tại không đúng' }, 400);
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .bind(newHash, user.id)
    .run();

  const currentToken = getCookie(c, SESSION_COOKIE_NAME);
  await deleteOtherSessions(c.env.DB, user.id, currentToken);

  await recordAuditLog(c.env.DB, {
    userId: user.id,
    action: 'change_password',
    ip: getClientIp(c),
    userAgent: c.req.header('User-Agent'),
  });

  return c.json({ ok: true });
});
