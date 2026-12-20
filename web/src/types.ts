export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'locked' | 'cancelled';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  business_name: string;
  plan: 'trial' | 'standard' | 'enterprise' | string;
  trial_ends_at: string | null;
  role: UserRole;
  status: UserStatus;
  status_reason: string | null;
  status_updated_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface MaskedShop {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_active: number;
  ingest_api_key_masked: string | null;
  sepay_api_key_masked: string | null;
  casso_secret_masked: string | null;
  created_at: string;
  bot_count?: number;
  group_count?: number;
  today_in_count?: number;
  today_in_amount?: number;
}

export interface ZaloBotDto {
  id: string;
  shop_id: string;
  name: string;
  is_active: number;
  created_at: string;
  webhook_url: string;
}

export interface ZaloGroupDto {
  id: string;
  shop_id: string;
  bot_id: string;
  chat_id: string | null;
  name: string;
  link_code: string | null;
  link_code_expires_at: string | null;
  notify_in: number;
  notify_out: number;
  show_balance: number;
  account_filter: string | null;
  va_filter: string | null;
  is_active: number;
  created_at: string;
}

export interface VaAliasDto {
  id: string;
  shop_id: string;
  va_code: string;
  label: string;
  created_at: string;
}

export interface DeliveryDto {
  id: string;
  transaction_id: string;
  group_id: string;
  group_name?: string;
  status: string;
  message_text: string;
  response_body: string | null;
  attempts: number;
  created_at: string;
}

export interface TransactionDto {
  id: string;
  shop_id: string;
  shop_name?: string;
  source: string;
  bank_name: string;
  account_number: string | null;
  va_code: string | null;
  va_label: string | null;
  direction: 'in' | 'out';
  amount: number;
  balance: number | null;
  content: string | null;
  reference_code: string | null;
  occurred_at: string;
  created_at: string;
  deliveries?: DeliveryDto[];
}

export interface RawLogDto {
  id: string;
  shop_id: string;
  source: string;
  payload_json: string;
  parse_status: string;
  error_message: string | null;
  created_at: string;
}

export interface AuditLogDto {
  id: string;
  user_id: string | null;
  shop_id: string | null;
  shop_name?: string | null;
  action: string;
  target_id: string | null;
  ip: string | null;
  user_agent: string | null;
  metadata_json: string | null;
  created_at: string;
}

export interface OverviewAlert {
  id: string;
  type: 'warning' | 'error';
  title: string;
  description: string;
  shopId: string;
}

export interface OverviewData {
  stats: {
    totalShops: number;
    activeShops: number;
    totalBots: number;
    totalGroups: number;
    unlinkedGroups: number;
    todayInCount: number;
    todayInAmount: number;
    recentFailedDeliveries: number;
  };
  recentTransactions: TransactionDto[];
  alerts: OverviewAlert[];
}

export interface ShopDetailData {
  shop: MaskedShop;
  bots: ZaloBotDto[];
  groups: ZaloGroupDto[];
  vaAliases: VaAliasDto[];
  stats: {
    todayInCount: number;
    todayInAmount: number;
    totalInAmount: number;
  };
  origin: string;
  iosShortcutIcloudUrl?: string | null;
}

export interface DeviceChannelStatus {
  lastSeenAt: string | null;
  parseStatus: string | null;
  recentHit: boolean;
}

export interface DeviceStatusData {
  ios: DeviceChannelStatus;
  android: DeviceChannelStatus;
}

export interface AdminSettingsData {
  ios_shortcut_icloud_url: string;
}

export interface AnalyticsData {
  range: { from: string; to: string };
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

export interface AdminOverviewData {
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

export interface AdminUserItem extends PublicUser {
  shop_count: number;
  linked_group_count: number;
  tx_in_count: number;
  tx_in_amount: number;
}

export interface AdminUsersListData {
  items: AdminUserItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminUserDetailData {
  user: PublicUser;
  shops: Array<{
    id: string;
    name: string;
    description: string;
    is_active: number;
    created_at: string;
    bot_count: number;
    group_count: number;
    tx_count: number;
    in_amount: number;
  }>;
  auditLogs: AuditLogDto[];
}
