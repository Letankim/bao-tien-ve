export interface AnalyticsRow {
  shop_id: string;
  shop_name: string;
  source: string;
  bank_name: string;
  direction: 'in' | 'out';
  amount: number;
  occurred_at: string;
}

export interface DateRangeResult {
  from: string;
  to: string;
  fromUtcIso: string;
  toUtcIso: string;
  prevFromUtcIso: string;
  prevToUtcIso: string;
  dayKeys: string[];
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;

function formatDateKeyFromVnMs(vnMs: number): string {
  const d = new Date(vnMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyToVnMidnightMs(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const m = dateStr.trim().match(DATE_RE);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d, 0, 0, 0, 0);
  // Reject invalid calendar dates like 2026-02-31
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

export function vnDateToUtcRange(
  fromDateStr?: string | null,
  toDateStr?: string | null,
  nowMs = Date.now(),
): DateRangeResult {
  const vnNow = new Date(nowMs + VN_OFFSET_MS);
  const todayVnMidnightMs = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate(),
    0,
    0,
    0,
    0,
  );

  let toVnMs = parseDateKeyToVnMidnightMs(toDateStr) ?? todayVnMidnightMs;
  let fromVnMs = parseDateKeyToVnMidnightMs(fromDateStr) ?? toVnMs - 13 * DAY_MS;

  if (fromVnMs > toVnMs) {
    const tmp = fromVnMs;
    fromVnMs = toVnMs;
    toVnMs = tmp;
  }

  const maxSpanMs = (MAX_DAYS - 1) * DAY_MS;
  if (toVnMs - fromVnMs > maxSpanMs) {
    fromVnMs = toVnMs - maxSpanMs;
  }

  const dayKeys: string[] = [];
  for (let t = fromVnMs; t <= toVnMs; t += DAY_MS) {
    dayKeys.push(formatDateKeyFromVnMs(t));
  }

  const spanMs = dayKeys.length * DAY_MS;
  const fromUtcMs = fromVnMs - VN_OFFSET_MS;
  const toUtcMs = toVnMs + DAY_MS - 1 - VN_OFFSET_MS;
  const prevFromUtcMs = fromUtcMs - spanMs;
  const prevToUtcMs = fromUtcMs - 1;

  return {
    from: formatDateKeyFromVnMs(fromVnMs),
    to: formatDateKeyFromVnMs(toVnMs),
    fromUtcIso: new Date(fromUtcMs).toISOString(),
    toUtcIso: new Date(toUtcMs).toISOString(),
    prevFromUtcIso: new Date(prevFromUtcMs).toISOString(),
    prevToUtcIso: new Date(prevToUtcMs).toISOString(),
    dayKeys,
  };
}

export interface AnalyticsReport {
  summary: {
    totalInAmount: number;
    totalOutAmount: number;
    netAmount: number;
    inCount: number;
    outCount: number;
    avgInAmount: number;
    prevInAmount: number;
    growthPercent: number | null;
    activeDays: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    inAmount: number;
    outAmount: number;
    netAmount: number;
    inCount: number;
    outCount: number;
  }>;
  byShop: Array<{
    shopId: string;
    shopName: string;
    inAmount: number;
    outAmount: number;
    inCount: number;
    outCount: number;
    sharePercent: number;
  }>;
  bySource: Array<{
    source: string;
    inAmount: number;
    inCount: number;
    sharePercent: number;
  }>;
  byBank: Array<{
    bankName: string;
    inAmount: number;
    inCount: number;
    sharePercent: number;
  }>;
  byHour: Array<{
    hour: string;
    inAmount: number;
    inCount: number;
  }>;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function buildAnalyticsReport(
  rows: AnalyticsRow[],
  prevInAmount: number,
  dayKeys: string[],
): AnalyticsReport {
  let totalInAmount = 0;
  let totalOutAmount = 0;
  let inCount = 0;
  let outCount = 0;

  const dailyMap = new Map<
    string,
    { inAmount: number; outAmount: number; inCount: number; outCount: number }
  >();
  for (const key of dayKeys) {
    dailyMap.set(key, { inAmount: 0, outAmount: 0, inCount: 0, outCount: 0 });
  }

  const shopMap = new Map<
    string,
    { shopId: string; shopName: string; inAmount: number; outAmount: number; inCount: number; outCount: number }
  >();
  const sourceMap = new Map<string, { source: string; inAmount: number; inCount: number }>();
  const bankMap = new Map<string, { bankName: string; inAmount: number; inCount: number }>();
  const hourBuckets = Array.from({ length: 24 }, (_, idx) => ({
    hour: `${String(idx).padStart(2, '0')}h`,
    inAmount: 0,
    inCount: 0,
  }));

  for (const row of rows) {
    const amount = Number(row.amount) || 0;
    const isIn = row.direction === 'in';
    const d = new Date(row.occurred_at);
    const vnMs = Number.isNaN(d.getTime()) ? null : d.getTime() + VN_OFFSET_MS;

    if (isIn) {
      totalInAmount += amount;
      inCount += 1;
    } else {
      totalOutAmount += amount;
      outCount += 1;
    }

    if (vnMs !== null) {
      const dateKey = formatDateKeyFromVnMs(vnMs);
      const dayBucket = dailyMap.get(dateKey);
      if (dayBucket) {
        if (isIn) {
          dayBucket.inAmount += amount;
          dayBucket.inCount += 1;
        } else {
          dayBucket.outAmount += amount;
          dayBucket.outCount += 1;
        }
      }
      if (isIn) {
        const vnHour = new Date(vnMs).getUTCHours();
        hourBuckets[vnHour].inAmount += amount;
        hourBuckets[vnHour].inCount += 1;
      }
    }

    const sEntry = shopMap.get(row.shop_id) ?? {
      shopId: row.shop_id,
      shopName: row.shop_name,
      inAmount: 0,
      outAmount: 0,
      inCount: 0,
      outCount: 0,
    };
    if (isIn) {
      sEntry.inAmount += amount;
      sEntry.inCount += 1;
    } else {
      sEntry.outAmount += amount;
      sEntry.outCount += 1;
    }
    shopMap.set(row.shop_id, sEntry);

    if (isIn) {
      const srcEntry = sourceMap.get(row.source) ?? { source: row.source, inAmount: 0, inCount: 0 };
      srcEntry.inAmount += amount;
      srcEntry.inCount += 1;
      sourceMap.set(row.source, srcEntry);

      const bankKey = row.bank_name || 'Khác';
      const bEntry = bankMap.get(bankKey) ?? { bankName: bankKey, inAmount: 0, inCount: 0 };
      bEntry.inAmount += amount;
      bEntry.inCount += 1;
      bankMap.set(bankKey, bEntry);
    }
  }

  const dailySeries = dayKeys.map((date) => {
    const b = dailyMap.get(date)!;
    const [, mo, da] = date.split('-');
    return {
      date,
      label: `${da}/${mo}`,
      inAmount: b.inAmount,
      outAmount: b.outAmount,
      netAmount: b.inAmount - b.outAmount,
      inCount: b.inCount,
      outCount: b.outCount,
    };
  });

  const activeDays = dailySeries.filter((d) => d.inCount > 0 || d.outCount > 0).length;
  const growthPercent =
    prevInAmount > 0 ? round1(((totalInAmount - prevInAmount) / prevInAmount) * 100) : null;

  const byShop = Array.from(shopMap.values())
    .sort((a, b) => b.inAmount - a.inAmount)
    .map((s) => ({
      ...s,
      sharePercent: totalInAmount > 0 ? round1((s.inAmount / totalInAmount) * 100) : 0,
    }));

  const bySource = Array.from(sourceMap.values())
    .sort((a, b) => b.inAmount - a.inAmount)
    .map((s) => ({
      ...s,
      sharePercent: totalInAmount > 0 ? round1((s.inAmount / totalInAmount) * 100) : 0,
    }));

  const byBank = Array.from(bankMap.values())
    .sort((a, b) => b.inAmount - a.inAmount)
    .map((b) => ({
      ...b,
      sharePercent: totalInAmount > 0 ? round1((b.inAmount / totalInAmount) * 100) : 0,
    }));

  return {
    summary: {
      totalInAmount,
      totalOutAmount,
      netAmount: totalInAmount - totalOutAmount,
      inCount,
      outCount,
      avgInAmount: inCount > 0 ? Math.round(totalInAmount / inCount) : 0,
      prevInAmount,
      growthPercent,
      activeDays,
    },
    dailySeries,
    byShop,
    bySource,
    byBank,
    byHour: hourBuckets,
  };
}
