import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import {
  csrfMiddleware,
  isPasswordContainingEmail,
  maskSecret,
  passwordSchema,
  phoneSchema,
  securityHeadersMiddleware,
} from '../src/lib/security';
import type { AppEnv } from '../src/types';

describe('Security helpers & middlewares', () => {
  it('masks secrets safely without exposing full keys', () => {
    expect(maskSecret(null)).toBeNull();
    expect(maskSecret('short')).toBe('••••••••');
    expect(maskSecret('btv_1234567890abcdef')).toBe('btv_••••••••cdef');
  });

  it('enforces strong commercial password rules and email/phone validation', () => {
    expect(passwordSchema.safeParse('abc123').success).toBe(false);
    expect(passwordSchema.safeParse('abcdefgh').success).toBe(false);
    expect(passwordSchema.safeParse('Matkhaukhongso').success).toBe(false);
    expect(passwordSchema.safeParse('matkhau123').success).toBe(false);
    // Missing special char
    expect(passwordSchema.safeParse('MatKhau123').success).toBe(false);
    // Common weak password
    expect(passwordSchema.safeParse('Password1!').success).toBe(false);
    // Leading/trailing whitespace
    expect(passwordSchema.safeParse(' 3doTech@2026').success).toBe(false);
    // Valid strong password
    expect(passwordSchema.safeParse('3doTech@2026').success).toBe(true);

    expect(isPasswordContainingEmail('MinhTran@2026', 'minhtran@company.vn')).toBe(true);
    expect(isPasswordContainingEmail('3doTech@2026', 'minhtran@company.vn')).toBe(false);

    expect(phoneSchema.safeParse('0912345678').data).toBe('0912345678');
    expect(phoneSchema.safeParse('+84 912 345 678').data).toBe('0912345678');
    expect(phoneSchema.safeParse('12345').success).toBe(false);
  });

  it('attaches security headers and Cache-Control: no-store on /api/*', async () => {
    const app = new Hono<AppEnv>();
    app.use('*', securityHeadersMiddleware);
    app.get('/api/ping', (c) => c.json({ ok: true }));
    app.get('/health', (c) => c.json({ ok: true }));

    const apiRes = await app.request('https://example.com/api/ping');
    expect(apiRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(apiRes.headers.get('X-Frame-Options')).toBe('DENY');
    expect(apiRes.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(apiRes.headers.get('Cache-Control')).toBe('no-store');
    expect(apiRes.headers.get('Strict-Transport-Security')).toContain('max-age=31536000');

    const healthRes = await app.request('http://localhost:8787/health');
    expect(healthRes.headers.get('Cache-Control')).toBeNull();
    expect(healthRes.headers.get('Strict-Transport-Security')).toBeNull();
  });

  it('blocks mutating dashboard API calls without CSRF header or matching origin', async () => {
    const app = new Hono<AppEnv>();
    app.use('/api/*', csrfMiddleware);
    app.post('/api/shops', (c) => c.json({ ok: true }));
    app.post('/api/ingest/ios', (c) => c.json({ ok: true }));
    app.post('/api/ingest/android', (c) => c.json({ ok: true }));
    app.post('/api/webhooks/sepay/s1', (c) => c.json({ ok: true }));

    const noHeader = await app.request('http://localhost:8787/api/shops', {
      method: 'POST',
      headers: { Origin: 'http://localhost:8787' },
    });
    expect(noHeader.status).toBe(403);

    const badOrigin = await app.request('http://localhost:8787/api/shops', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://evil.example',
      },
    });
    expect(badOrigin.status).toBe(403);

    const valid = await app.request('http://localhost:8787/api/shops', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'http://localhost:8787',
      },
    });
    expect(valid.status).toBe(200);

    const ingest = await app.request('http://localhost:8787/api/ingest/ios', {
      method: 'POST',
    });
    expect(ingest.status).toBe(200);

    const ingestAndroid = await app.request('http://localhost:8787/api/ingest/android', {
      method: 'POST',
    });
    expect(ingestAndroid.status).toBe(200);

    const webhook = await app.request('http://localhost:8787/api/webhooks/sepay/s1', {
      method: 'POST',
    });
    expect(webhook.status).toBe(200);
  });
});
