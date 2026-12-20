export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_ENCRYPTION_KEY?: string;
  APP_NAME?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_NAME?: string;
  DISABLE_AUTO_SEED?: string;
  IOS_SHORTCUT_ICLOUD_URL?: string;
}

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'locked' | 'cancelled';

export interface User {
  id: string;
  email: string;
  password_hash: string;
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

export type PublicUser = Omit<User, 'password_hash'>;

export interface Shop {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_active: number;
  ingest_api_key: string;
  sepay_api_key: string | null;
  casso_secret: string | null;
  created_at: string;
}

export interface ZaloBot {
  id: string;
  shop_id: string;
  name: string;
  token_encrypted: string;
  webhook_secret: string;
  is_active: number;
  created_at: string;
}

export interface ZaloGroup {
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

export interface VaAlias {
  id: string;
  shop_id: string;
  va_code: string;
  label: string;
  created_at: string;
}

export interface RawLog {
  id: string;
  shop_id: string;
  source: string;
  payload_json: string;
  parse_status: string;
  error_message: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  shop_id: string;
  source: string;
  dedup_hash: string;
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
}

export interface Delivery {
  id: string;
  transaction_id: string;
  group_id: string;
  status: string;
  message_text: string;
  response_body: string | null;
  attempts: number;
  created_at: string;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  shop_id: string | null;
  action: string;
  target_id: string | null;
  ip: string | null;
  user_agent: string | null;
  metadata_json: string | null;
  created_at: string;
}

export interface AppVariables {
  user: PublicUser | null;
}

export interface AppEnv {
  Bindings: Env;
  Variables: AppVariables;
}
