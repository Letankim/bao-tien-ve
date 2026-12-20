export interface LabelMeta {
  label: string;
  color: string;
}

export const SOURCE_META: Record<string, LabelMeta> = {
  ios_shortcut: { label: 'iOS Shortcuts', color: 'blue' },
  android: { label: 'Android', color: 'green' },
  sepay: { label: 'SePay', color: 'cyan' },
  casso: { label: 'Casso', color: 'purple' },
  zalo_webhook: { label: 'Zalo Webhook', color: 'geekblue' },
  test: { label: 'Kiểm thử', color: 'default' },
};

export const DELIVERY_STATUS_META: Record<string, LabelMeta> = {
  sent: { label: 'Đã gửi', color: 'success' },
  failed: { label: 'Gửi lỗi', color: 'error' },
  dry_run: { label: 'Xem trước', color: 'processing' },
};

export const PARSE_STATUS_META: Record<string, LabelMeta> = {
  parsed: { label: 'Thành công', color: 'success' },
  processed: { label: 'Đã xử lý', color: 'success' },
  duplicate: { label: 'Trùng lặp', color: 'default' },
  ignored: { label: 'Bỏ qua', color: 'warning' },
  failed: { label: 'Lỗi phân tích', color: 'error' },
  pending: { label: 'Đang xử lý', color: 'processing' },
  linked: { label: 'Đã liên kết', color: 'success' },
  ping_ok: { label: 'Kiểm tra kết nối', color: 'cyan' },
};

export const AUDIT_ACTION_META: Record<string, LabelMeta> = {
  login: { label: 'Đăng nhập', color: 'success' },
  login_failed: { label: 'Đăng nhập thất bại', color: 'error' },
  login_blocked: { label: 'Đăng nhập bị chặn', color: 'volcano' },
  register: { label: 'Đăng ký trải nghiệm', color: 'blue' },
  logout: { label: 'Đăng xuất', color: 'default' },
  logout_all: { label: 'Đăng xuất mọi thiết bị', color: 'warning' },
  profile_update: { label: 'Cập nhật hồ sơ', color: 'processing' },
  change_password: { label: 'Đổi mật khẩu', color: 'warning' },
  shop_create: { label: 'Tạo cửa hàng', color: 'green' },
  shop_update: { label: 'Cập nhật cửa hàng', color: 'processing' },
  shop_delete: { label: 'Xóa cửa hàng', color: 'error' },
  key_reveal: { label: 'Xem khóa bí mật', color: 'gold' },
  key_rotate: { label: 'Đổi khóa bí mật', color: 'volcano' },
  bot_create: { label: 'Thêm Bot Zalo', color: 'cyan' },
  bot_delete: { label: 'Xóa Bot Zalo', color: 'error' },
  group_create: { label: 'Thêm nhóm Zalo', color: 'cyan' },
  group_delete: { label: 'Xóa nhóm Zalo', color: 'error' },
  group_linked: { label: 'Liên kết nhóm Zalo', color: 'success' },
  admin_user_lock: { label: 'Khóa tài khoản', color: 'volcano' },
  admin_user_unlock: { label: 'Mở khóa tài khoản', color: 'success' },
  admin_user_cancel: { label: 'Hủy tài khoản', color: 'error' },
  admin_user_restore: { label: 'Khôi phục tài khoản', color: 'cyan' },
  admin_user_update: { label: 'Cập nhật gói/quyền', color: 'processing' },
  admin_user_delete: { label: 'Xóa vĩnh viễn TK', color: 'error' },
  admin_settings_update: { label: 'Cập nhật cấu hình hệ thống', color: 'processing' },
  macrodroid_export: { label: 'Tải cấu hình Android', color: 'cyan' },
};

export const USER_STATUS_META: Record<string, LabelMeta> = {
  active: { label: 'Đang hoạt động', color: 'success' },
  locked: { label: 'Đang khóa', color: 'warning' },
  cancelled: { label: 'Đã hủy', color: 'error' },
};

export const USER_ROLE_META: Record<string, LabelMeta> = {
  admin: { label: 'Quản trị viên', color: 'magenta' },
  user: { label: 'Khách hàng', color: 'default' },
};

export const PLAN_META: Record<string, LabelMeta> = {
  trial: { label: 'Trải nghiệm miễn phí', color: 'blue' },
  standard: { label: 'Tiêu chuẩn', color: 'green' },
  enterprise: { label: 'Doanh nghiệp', color: 'purple' },
};

export function getMeta(map: Record<string, LabelMeta>, key: string): LabelMeta {
  return map[key] ?? { label: key, color: 'default' };
}
