import { vnDateToUtcRange } from './analytics';

export interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  business_name: string;
  plan: string;
  role: string;
  status: string;
  created_at: string;
}

export interface AdminShopRow {
  id: string;
  user_id: string;
  is_active: number;
}

export interface AdminGroupRow {
  id: string;
  shop_id: string;
  chat_id: string | null;
  is_active: number;
}

export interface AdminTxRow {
  shop_id: string;
  source: string;
  direction: 'in' | 'out';
  amount: number;
  occurred_at: string;
}

export interface AdminDeliveryCountRow {
  status: string;
  cnt: number;
}

export interface BuildAdminAnalyticsInput {
  from?: string | null;
  to?: string | null;
  nowMs?: number;
  users: AdminUserRow[];
  shops: AdminShopRow[];
  botCount: number;
  groups: AdminGroupRow[];
  transactionsInRange: AdminTxRow[];
  totalAllTimeInAmount: number;
  deliveryCounts: AdminDeliveryCountRow[];
}

export interface AdminAnalyticsResult {
  range: { from: string; to: string };
  summary: {
    totalUsers: number;
    activeUsers: number;
    lockedUsers: number;
    cancelledUsers: number;
    adminUsers: number;
    newUsersInRange: number;
    prevNewUsers: number;
    userGrowthPercent: number | null;
    totalShops: number;
    activeShops: number;
    totalBots: number;
    totalGroups: number;
    linkedGroups: number;
    totalTransactionsInRange: number;
    totalInAmountInRange: number;
    totalAllTimeInAmount: number;
    sentDeliveries: number;
    failedDeliveries: number;
  };
  ratios: {
    activeRate: number;
    lockedRate: number;
    cancelledRate: number;
    churnRate: number;
    activationRate: number;
    zaloConnectedRate: number;
    deliverySuccessRate: number;
  };
  dailySignups: Array<{
    date: string;
    label: string;
    newUsers: number;
    cumulativeUsers: number;
  }>;
  byStatus: Array<{ status: string; count: number; sharePercent: number }>;
  byPlan: Array<{ plan: string; count: number; sharePercent: number }>;
  bySource: Array<{ source: string; txCount: number; inAmount: number; sharePercent: number }>;
  topBusinesses: Array<{
    userId: string;
    name: string;
    businessName: string;
    email: string;
    shopCount: number;
    txCount: number;
    inAmount: number;
  }>;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function pct(num: number, den: number): number {
  if (!Number.isFinite(den) || den <= 0) return 0;
  return round1((num / den) * 100);
}

function toVnDateKey(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const vn = new Date(ms + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toShortLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

export function buildAdminAnalytics(input: BuildAdminAnalyticsInput): AdminAnalyticsResult {
  const range = vnDateToUtcRange(input.from, input.to, input.nowMs);
  const fromMs = Date.parse(range.fromUtcIso);
  const toMs = Date.parse(range.toUtcIso);
  const prevFromMs = Date.parse(range.prevFromUtcIso);
  const prevToMs = Date.parse(range.prevToUtcIso);

  const users = input.users;
  const totalUsers = users.length;
  let activeUsers = 0;
  let lockedUsers = 0;
  let cancelledUsers = 0;
  let adminUsers = 0;
  let newUsersInRange = 0;
  let prevNewUsers = 0;
  let cumulativeBeforeRange = 0;

  const dailyMap = new Map<string, number>();
  for (const key of range.dayKeys) {
    dailyMap.set(key, 0);
  }

  const planCounts = new Map<string, number>();
  const userById = new Map<string, AdminUserRow>();

  for (const u of users) {
    userById.set(u.id, u);
    const status = u.status || 'active';
    if (status === 'locked') lockedUsers++;
    else if (status === 'cancelled') cancelledUsers++;
    else activeUsers++;

    if (u.role === 'admin') adminUsers++;

    const plan = u.plan || 'trial';
    planCounts.set(plan, (planCounts.get(plan) ?? 0) + 1);

    const createdMs = Date.parse(u.created_at);
    if (Number.isFinite(createdMs)) {
      if (createdMs < fromMs) {
        cumulativeBeforeRange++;
      }
      if (createdMs >= fromMs && createdMs <= toMs) {
        newUsersInRange++;
        const key = toVnDateKey(u.created_at);
        if (dailyMap.has(key)) {
          dailyMap.set(key, (dailyMap.get(key) ?? 0) + 1);
        }
      } else if (createdMs >= prevFromMs && createdMs <= prevToMs) {
        prevNewUsers++;
      }
    }
  }

  let runningCumulative = cumulativeBeforeRange;
  const dailySignups = range.dayKeys.map((date) => {
    const newUsers = dailyMap.get(date) ?? 0;
    runningCumulative += newUsers;
    return {
      date,
      label: toShortLabel(date),
      newUsers,
      cumulativeUsers: runningCumulative,
    };
  });

  const userGrowthPercent =
    prevNewUsers > 0 ? round1(((newUsersInRange - prevNewUsers) / prevNewUsers) * 100) : null;

  const totalShops = input.shops.length;
  let activeShops = 0;
  const shopOwnerMap = new Map<string, string>();
  const usersWithShop = new Set<string>();
  const userShopCounts = new Map<string, number>();

  for (const s of input.shops) {
    if (Number(s.is_active) === 1) activeShops++;
    shopOwnerMap.set(s.id, s.user_id);
    usersWithShop.add(s.user_id);
    userShopCounts.set(s.user_id, (userShopCounts.get(s.user_id) ?? 0) + 1);
  }

  const totalGroups = input.groups.length;
  let linkedGroups = 0;
  const usersWithLinkedZalo = new Set<string>();

  for (const g of input.groups) {
    if (g.chat_id && g.chat_id.trim().length > 0) {
      linkedGroups++;
      const ownerId = shopOwnerMap.get(g.shop_id);
      if (ownerId) {
        usersWithLinkedZalo.add(ownerId);
      }
    }
  }

  const totalTransactionsInRange = input.transactionsInRange.length;
  let totalInAmountInRange = 0;
  const sourceAgg = new Map<string, { txCount: number; inAmount: number }>();
  const businessAgg = new Map<string, { txCount: number; inAmount: number }>();

  for (const tx of input.transactionsInRange) {
    const amount = Number(tx.amount) || 0;
    const isIn = tx.direction === 'in';
    if (isIn) totalInAmountInRange += amount;

    const src = tx.source || 'unknown';
    const curSrc = sourceAgg.get(src) ?? { txCount: 0, inAmount: 0 };
    curSrc.txCount += 1;
    if (isIn) curSrc.inAmount += amount;
    sourceAgg.set(src, curSrc);

    const ownerId = shopOwnerMap.get(tx.shop_id);
    if (ownerId) {
      const curBiz = businessAgg.get(ownerId) ?? { txCount: 0, inAmount: 0 };
      curBiz.txCount += 1;
      if (isIn) curBiz.inAmount += amount;
      businessAgg.set(ownerId, curBiz);
    }
  }

  let sentDeliveries = 0;
  let failedDeliveries = 0;
  for (const row of input.deliveryCounts) {
    const cnt = Number(row.cnt) || 0;
    if (row.status === 'sent') sentDeliveries += cnt;
    else if (row.status === 'failed') failedDeliveries += cnt;
  }

  const byStatus = [
    { status: 'active', count: activeUsers, sharePercent: pct(activeUsers, totalUsers) },
    { status: 'locked', count: lockedUsers, sharePercent: pct(lockedUsers, totalUsers) },
    { status: 'cancelled', count: cancelledUsers, sharePercent: pct(cancelledUsers, totalUsers) },
  ];

  const byPlan = Array.from(planCounts.entries())
    .map(([plan, count]) => ({
      plan,
      count,
      sharePercent: pct(count, totalUsers),
    }))
    .sort((a, b) => b.count - a.count);

  const bySource = Array.from(sourceAgg.entries())
    .map(([source, agg]) => ({
      source,
      txCount: agg.txCount,
      inAmount: agg.inAmount,
      sharePercent: pct(agg.txCount, totalTransactionsInRange),
    }))
    .sort((a, b) => b.inAmount - a.inAmount || b.txCount - a.txCount);

  const topBusinesses = Array.from(businessAgg.entries())
    .map(([userId, agg]) => {
      const u = userById.get(userId);
      return {
        userId,
        name: u?.name || u?.email || 'Không xác định',
        businessName: u?.business_name || '',
        email: u?.email || '',
        shopCount: userShopCounts.get(userId) ?? 0,
        txCount: agg.txCount,
        inAmount: agg.inAmount,
      };
    })
    .sort((a, b) => b.inAmount - a.inAmount || b.txCount - a.txCount)
    .slice(0, 8);

  return {
    range: { from: range.from, to: range.to },
    summary: {
      totalUsers,
      activeUsers,
      lockedUsers,
      cancelledUsers,
      adminUsers,
      newUsersInRange,
      prevNewUsers,
      userGrowthPercent,
      totalShops,
      activeShops,
      totalBots: Number(input.botCount) || 0,
      totalGroups,
      linkedGroups,
      totalTransactionsInRange,
      totalInAmountInRange,
      totalAllTimeInAmount: Number(input.totalAllTimeInAmount) || 0,
      sentDeliveries,
      failedDeliveries,
    },
    ratios: {
      activeRate: pct(activeUsers, totalUsers),
      lockedRate: pct(lockedUsers, totalUsers),
      cancelledRate: pct(cancelledUsers, totalUsers),
      churnRate: pct(lockedUsers + cancelledUsers, totalUsers),
      activationRate: pct(usersWithShop.size, totalUsers),
      zaloConnectedRate: pct(usersWithLinkedZalo.size, totalUsers),
      deliverySuccessRate: pct(sentDeliveries, sentDeliveries + failedDeliveries),
    },
    dailySignups,
    byStatus,
    byPlan,
    bySource,
    topBusinesses,
  };
}
