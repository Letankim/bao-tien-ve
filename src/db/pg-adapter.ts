import pg from 'pg';

const { Pool, types } = pg;

// Parse PostgreSQL BIGINT / INT8 (OID 20) as JavaScript number (safe up to 9e15 for VND & timestamps)
types.setTypeParser(20, (val: string) => Number(val));

export function convertPlaceholdersToPg(sql: string): string {
  let out = '';
  let index = 0;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Escaped single quote inside string literal
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      index++;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }

  return out;
}

export interface PgPoolOptions {
  caCert?: string;
  disableSsl?: boolean;
}

export function createPgPool(databaseUrl: string, options: PgPoolOptions = {}): pg.Pool {
  const url = new URL(databaseUrl);
  // Remove sslmode from URL so explicit `ssl` config takes full precedence with Aiven certs
  url.searchParams.delete('sslmode');

  const ssl = options.disableSsl
    ? false
    : options.caCert
      ? { ca: options.caCert.replace(/\\n/g, '\n'), rejectUnauthorized: true }
      : { rejectUnauthorized: false };

  return new Pool({
    connectionString: url.toString(),
    ssl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

export async function runPgMigrations(pool: pg.Pool, sqlText: string): Promise<void> {
  await pool.query(sqlText);
}

class PgPreparedStatement {
  private pool: pg.Pool;
  private pgSql: string;
  private params: unknown[];

  constructor(pool: pg.Pool, pgSql: string, params: unknown[] = []) {
    this.pool = pool;
    this.pgSql = pgSql;
    this.params = params;
  }

  bind(...values: unknown[]): PgPreparedStatement {
    return new PgPreparedStatement(this.pool, this.pgSql, values);
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const res = await this.pool.query(this.pgSql, this.params);
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) {
      return (row[colName] as T) ?? null;
    }
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{
    results: T[];
    success: boolean;
    meta: Record<string, unknown>;
  }> {
    const res = await this.pool.query(this.pgSql, this.params);
    return {
      results: res.rows as T[],
      success: true,
      meta: { changes: res.rowCount ?? 0 },
    };
  }

  async run(): Promise<{
    results: Record<string, unknown>[];
    success: boolean;
    meta: Record<string, unknown>;
  }> {
    const res = await this.pool.query(this.pgSql, this.params);
    return {
      results: res.rows as Record<string, unknown>[],
      success: true,
      meta: { changes: res.rowCount ?? 0 },
    };
  }
}

export function createPgD1Adapter(pool: pg.Pool): D1Database {
  const adapter = {
    prepare(sql: string) {
      return new PgPreparedStatement(pool, convertPlaceholdersToPg(sql));
    },
    async batch(statements: PgPreparedStatement[]) {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      return results;
    },
    async exec(sql: string) {
      await pool.query(sql);
      return { count: 1, duration: 0 };
    },
  };
  return adapter as unknown as D1Database;
}
