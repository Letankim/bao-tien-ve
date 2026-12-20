import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createPgD1Adapter, createPgPool, runPgMigrations } from './db/pg-adapter';
import workerApp from './index';
import {
  ASSET_CACHE_CONTROL,
  HTML_CACHE_CONTROL,
  STATIC_CSP,
  isStaticAssetPath,
} from './lib/static';
import { seedDefaultAdmin } from './services/seeder';
import type { Env } from './types';

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[LOI] Thieu bien moi truong DATABASE_URL (Service URI tu Aiven PostgreSQL).');
    process.exit(1);
  }

  const encryptionKey = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!encryptionKey || encryptionKey.length < 16) {
    console.error(
      '[LOI] Thieu hoac qua ngan bien moi truong APP_ENCRYPTION_KEY (can toi thieu 16 ky tu).',
    );
    process.exit(1);
  }

  const appName = process.env.APP_NAME?.trim() || '3DO Money';
  const port = Number.parseInt(process.env.PORT ?? '8787', 10) || 8787;
  const disableSsl = process.env.DATABASE_SSL?.toLowerCase() === 'false';
  const caCert = process.env.DATABASE_CA_CERT?.trim() || undefined;

  console.log(`[INFO] Dang ket noi PostgreSQL...`);
  const pool = createPgPool(databaseUrl, { caCert, disableSsl });

  const migrationPath = resolve(process.cwd(), 'migrations-pg', '0001_init.sql');
  const migrationSql = await readFile(migrationPath, 'utf-8');
  await runPgMigrations(pool, migrationSql);
  console.log('[INFO] Da dong bo schema PostgreSQL (migrations-pg/0001_init.sql).');

  const env: Env = {
    DB: createPgD1Adapter(pool),
    APP_ENCRYPTION_KEY: encryptionKey,
    APP_NAME: appName,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL?.trim() || undefined,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD?.trim() || undefined,
    ADMIN_NAME: process.env.ADMIN_NAME?.trim() || undefined,
    DISABLE_AUTO_SEED: process.env.DISABLE_AUTO_SEED?.trim() || undefined,
    IOS_SHORTCUT_ICLOUD_URL: process.env.IOS_SHORTCUT_ICLOUD_URL?.trim() || undefined,
  };

  if (env.DISABLE_AUTO_SEED !== 'true') {
    const seedResult = await seedDefaultAdmin(env);
    console.log(
      `[INFO] Tai khoan quan tri mac dinh san sang: ${seedResult.email} (${seedResult.created ? 'created' : 'existing'})`,
    );
  }

  const clientRoot = resolve(process.cwd(), 'dist-client');
  const indexHtmlPath = resolve(clientRoot, 'index.html');
  let indexHtml: string;
  try {
    indexHtml = await readFile(indexHtmlPath, 'utf-8');
  } catch (err) {
    console.error(`[LOI] Khong tim thay file build frontend tai ${indexHtmlPath}. Hay chay npm run build:web truoc.`, err);
    process.exit(1);
  }

  const nodeApp = new Hono();

  // Security and cache headers for static SPA responses
  nodeApp.use('*', async (c, next) => {
    await next();
    if (!c.req.path.startsWith('/api/') && c.req.path !== '/health') {
      c.header('X-Content-Type-Options', 'nosniff');
      c.header('X-Frame-Options', 'DENY');
      c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
      c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
      c.header('Content-Security-Policy', STATIC_CSP);

      const contentType = c.res.headers.get('Content-Type') ?? '';
      if (c.req.path.startsWith('/assets/') && c.res.status === 200) {
        c.header('Cache-Control', ASSET_CACHE_CONTROL);
      } else if (
        c.req.path === '/' ||
        c.req.path === '/index.html' ||
        contentType.includes('text/html')
      ) {
        c.header('Cache-Control', HTML_CACHE_CONTROL);
      }
    }
  });

  // Delegate API and health endpoints directly to the shared Hono Worker app
  nodeApp.all('/api/*', (c) => workerApp.fetch(c.req.raw, env));
  nodeApp.get('/health', (c) => workerApp.fetch(c.req.raw, env));

  // Serve built Vite SPA static assets
  nodeApp.use('/*', serveStatic({ root: clientRoot }));

  // SPA fallback for React Router client routes (never serve HTML for missing static assets)
  nodeApp.all('*', (c) => {
    if (isStaticAssetPath(c.req.path) || (c.req.method !== 'GET' && c.req.method !== 'HEAD')) {
      return c.text('Not found', 404);
    }
    c.header('Cache-Control', HTML_CACHE_CONTROL);
    return c.html(indexHtml);
  });

  const server = serve(
    {
      fetch: nodeApp.fetch,
      hostname: '0.0.0.0',
      port,
    },
    (info) => {
      console.log(`[INFO] ${appName} (Render/Node) dang chay tai http://0.0.0.0:${info.port}`);
    },
  );

  const shutdown = () => {
    console.log('[INFO] Dang dung server...');
    server.close(() => {
      void pool.end().finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[LOI] Khong the khoi dong server:', err);
  process.exit(1);
});
