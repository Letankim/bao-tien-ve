import { Hono } from 'hono';
import { MAX_BODY_BYTES } from './config/limits';
import { sessionMiddleware } from './lib/auth';
import {
  bodySizeLimitMiddleware,
  csrfMiddleware,
  securityHeadersMiddleware,
} from './lib/security';
import { HTML_CACHE_CONTROL, STATIC_CSP, isStaticAssetPath } from './lib/static';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { ingestRoutes } from './routes/ingest';
import { shopRoutes } from './routes/shops';
import type { AppEnv } from './types';

const app = new Hono<AppEnv>();

app.use('*', securityHeadersMiddleware);
app.use('/api/*', bodySizeLimitMiddleware(MAX_BODY_BYTES));
app.use('/api/*', csrfMiddleware);
app.use('/api/*', sessionMiddleware);

app.get('/health', (c) => c.json({ ok: true }));

app.route('/', ingestRoutes);
app.route('/', authRoutes);
app.route('/', adminRoutes);
app.route('/', shopRoutes);

app.all('/api/*', (c) => c.json({ ok: false, error: 'Not found', code: 'NOT_FOUND' }, 404));

app.all('*', async (c) => {
  if (isStaticAssetPath(c.req.path)) {
    return c.text('Not found', 404);
  }

  if ((c.req.method === 'GET' || c.req.method === 'HEAD') && c.env.ASSETS) {
    const assetReq = new Request(new URL('/', c.req.url), { method: c.req.method });
    const assetRes = await c.env.ASSETS.fetch(assetReq);
    const headers = new Headers(assetRes.headers);
    const contentType = headers.get('Content-Type') ?? '';
    if (!contentType.includes('text/html')) {
      headers.set('Content-Type', 'text/html; charset=utf-8');
    }
    headers.set('Cache-Control', HTML_CACHE_CONTROL);
    headers.set('Content-Security-Policy', STATIC_CSP);
    return new Response(assetRes.body, {
      status: assetRes.status,
      headers,
    });
  }

  return c.text('Not found', 404);
});

app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ ok: false, error: 'Đã xảy ra lỗi hệ thống', code: 'INTERNAL_ERROR' }, 500);
});

export default app;
