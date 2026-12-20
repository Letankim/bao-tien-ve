import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Progress,
  QRCode,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Steps,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  AppleOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  BarChartOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  HistoryOutlined,
  LockOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SaveOutlined,
  ShopOutlined,
  StopOutlined,
  TeamOutlined,
  UnlockOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../api/client';
import { SectionTitle } from '../components/SectionTitle';
import { useAuth } from '../context/AuthContext';
import type {
  AdminOverviewData,
  AdminSettingsData,
  AdminUserDetailData,
  AdminUserItem,
  AdminUsersListData,
} from '../types';
import { formatVnDateTime, formatVnd } from '../utils/format';
import {
  AUDIT_ACTION_META,
  getMeta,
  PLAN_META,
  SOURCE_META,
  USER_ROLE_META,
  USER_STATUS_META,
} from '../utils/labels';

type PresetKey = '7d' | '30d' | '90d' | '365d' | 'custom';

const STATUS_COLORS: Record<string, string> = {
  active: '#16a34a',
  locked: '#d97706',
  cancelled: '#dc2626',
};

const PLAN_COLORS: Record<string, string> = {
  trial: '#2563eb',
  standard: '#16a34a',
  enterprise: '#7c3aed',
};

function getPresetRange(preset: Exclude<PresetKey, 'custom'>): [Dayjs, Dayjs] {
  const today = dayjs();
  if (preset === '7d') return [today.subtract(6, 'day'), today];
  if (preset === '30d') return [today.subtract(29, 'day'), today];
  if (preset === '90d') return [today.subtract(89, 'day'), today];
  return [today.subtract(364, 'day'), today];
}

function getDaysActive(createdAt: string): number {
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000)));
}

export function AdminSystemPage() {
  const { user: currentAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'settings'>('overview');

  // System settings state (iOS 1-click Shortcut iCloud URL)
  const [settingsForm] = Form.useForm<AdminSettingsData>();
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [savedShortcutUrl, setSavedShortcutUrl] = useState('');

  // Overview state
  const [preset, setPreset] = useState<PresetKey>('30d');
  const [overviewRange, setOverviewRange] = useState<[Dayjs, Dayjs]>(() => getPresetRange('30d'));
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // Users list state
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [joinRange, setJoinRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [usersData, setUsersData] = useState<AdminUsersListData | null>(null);
  const [usersLoading, setUsersLoading] = useState(false);

  // Detail drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<AdminUserDetailData | null>(null);

  // Status modal (lock/cancel)
  const [statusModal, setStatusModal] = useState<{
    open: boolean;
    target: AdminUserItem | null;
    nextStatus: 'active' | 'locked' | 'cancelled';
  }>({ open: false, target: null, nextStatus: 'locked' });
  const [statusForm] = Form.useForm<{ reason?: string }>();
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Edit plan/role modal
  const [editModal, setEditModal] = useState<{
    open: boolean;
    target: AdminUserItem | null;
  }>({ open: false, target: null });
  const [editForm] = Form.useForm<{ plan: string; role: string }>();
  const [editSubmitting, setEditSubmitting] = useState(false);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const qs = new URLSearchParams({
        from: overviewRange[0].format('YYYY-MM-DD'),
        to: overviewRange[1].format('YYYY-MM-DD'),
      });
      const res = await apiRequest<AdminOverviewData>(`/api/admin/overview?${qs.toString()}`);
      setOverview(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải thống kê hệ thống');
    } finally {
      setOverviewLoading(false);
    }
  }, [overviewRange]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const qs = new URLSearchParams({
        status: statusFilter,
        plan: planFilter,
        role: roleFilter,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (search.trim()) qs.set('search', search.trim());
      if (joinRange) {
        qs.set('from', joinRange[0].format('YYYY-MM-DD'));
        qs.set('to', joinRange[1].format('YYYY-MM-DD'));
      }
      const res = await apiRequest<AdminUsersListData>(`/api/admin/users?${qs.toString()}`);
      setUsersData(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải danh sách người dùng');
    } finally {
      setUsersLoading(false);
    }
  }, [search, statusFilter, planFilter, roleFilter, joinRange, page, pageSize]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'users') {
      void loadUsers();
    }
  }, [activeTab, loadUsers]);

  const loadSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await apiRequest<AdminSettingsData>('/api/admin/settings');
      const url = res.ios_shortcut_icloud_url ?? '';
      setSavedShortcutUrl(url);
      settingsForm.setFieldsValue({ ios_shortcut_icloud_url: url });
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải cấu hình hệ thống');
    } finally {
      setSettingsLoading(false);
    }
  }, [settingsForm]);

  useEffect(() => {
    if (activeTab === 'settings') {
      void loadSettings();
    }
  }, [activeTab, loadSettings]);

  const handleSaveSettings = async () => {
    try {
      const values = await settingsForm.validateFields();
      setSettingsSaving(true);
      const res = await apiRequest<AdminSettingsData>('/api/admin/settings', {
        method: 'PUT',
        body: {
          ios_shortcut_icloud_url: (values.ios_shortcut_icloud_url ?? '').trim(),
        },
      });
      const url = res.ios_shortcut_icloud_url ?? '';
      setSavedShortcutUrl(url);
      settingsForm.setFieldsValue({ ios_shortcut_icloud_url: url });
      message.success('Đã lưu liên kết iCloud Shortcut cho toàn hệ thống');
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : 'Lưu cấu hình thất bại');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleOpenDetail = async (item: AdminUserItem) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await apiRequest<AdminUserDetailData>(`/api/admin/users/${item.id}`);
      setDetail(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải chi tiết người dùng');
    } finally {
      setDetailLoading(false);
    }
  };

  const openStatusModal = (target: AdminUserItem, nextStatus: 'active' | 'locked' | 'cancelled') => {
    statusForm.resetFields();
    setStatusModal({ open: true, target, nextStatus });
  };

  const handleSubmitStatus = async () => {
    if (!statusModal.target) return;
    try {
      const values = await statusForm.validateFields();
      setStatusSubmitting(true);
      await apiRequest(`/api/admin/users/${statusModal.target.id}/status`, {
        method: 'PATCH',
        body: {
          status: statusModal.nextStatus,
          reason: values.reason,
        },
      });
      message.success(
        statusModal.nextStatus === 'locked'
          ? 'Đã khóa tài khoản và thu hồi mọi phiên đăng nhập'
          : statusModal.nextStatus === 'cancelled'
            ? 'Đã hủy tài khoản và thu hồi mọi phiên đăng nhập'
            : 'Đã kích hoạt lại tài khoản thành công',
      );
      setStatusModal({ open: false, target: null, nextStatus: 'locked' });
      void loadUsers();
      void loadOverview();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : 'Cập nhật trạng thái thất bại');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const openEditModal = (target: AdminUserItem) => {
    editForm.setFieldsValue({ plan: target.plan, role: target.role });
    setEditModal({ open: true, target });
  };

  const handleSubmitEdit = async () => {
    if (!editModal.target) return;
    try {
      const values = await editForm.validateFields();
      setEditSubmitting(true);
      await apiRequest(`/api/admin/users/${editModal.target.id}`, {
        method: 'PATCH',
        body: values,
      });
      message.success('Đã cập nhật gói dịch vụ và vai trò');
      setEditModal({ open: false, target: null });
      void loadUsers();
      void loadOverview();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : 'Cập nhật thất bại');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteUser = async (target: AdminUserItem) => {
    try {
      await apiRequest(`/api/admin/users/${target.id}`, { method: 'DELETE' });
      message.success('Đã xóa vĩnh viễn tài khoản');
      void loadUsers();
      void loadOverview();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể xóa tài khoản');
    }
  };

  const statusPieData = useMemo(() => {
    if (!overview) return [];
    return overview.byStatus
      .filter((s) => s.count > 0)
      .map((s) => ({
        name: getMeta(USER_STATUS_META, s.status).label,
        value: s.count,
        key: s.status,
        share: s.sharePercent,
      }));
  }, [overview]);

  const planPieData = useMemo(() => {
    if (!overview) return [];
    return overview.byPlan
      .filter((p) => p.count > 0)
      .map((p) => ({
        name: getMeta(PLAN_META, p.plan).label,
        value: p.count,
        key: p.plan,
        share: p.sharePercent,
      }));
  }, [overview]);

  const userColumns: ColumnsType<AdminUserItem> = [
    {
      title: 'Người dùng & Doanh nghiệp',
      key: 'user',
      width: 260,
      fixed: 'left',
      render: (_, r) => (
        <div style={{ lineHeight: 1.4 }}>
          <div style={{ fontWeight: 600, color: '#111827' }}>
            {r.name || 'Chưa cập nhật'}
            {r.id === currentAdmin?.id ? (
              <Tag color="blue" style={{ marginLeft: 6, fontSize: 11 }}>
                Bạn
              </Tag>
            ) : null}
          </div>
          <div style={{ fontSize: 12, color: '#4b5563' }}>{r.email}</div>
          <div style={{ fontSize: 12, color: '#6b7280' }}>
            {[r.business_name, r.phone].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Vai trò / Gói',
      key: 'role_plan',
      width: 170,
      render: (_, r) => {
        const roleMeta = getMeta(USER_ROLE_META, r.role);
        const planMeta = getMeta(PLAN_META, r.plan);
        return (
          <Space direction="vertical" size={4}>
            <Tag color={roleMeta.color} style={{ marginInlineEnd: 0 }}>
              {roleMeta.label}
            </Tag>
            <Tag color={planMeta.color} style={{ marginInlineEnd: 0 }}>
              {planMeta.label}
            </Tag>
          </Space>
        );
      },
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 155,
      render: (_, r) => {
        const meta = getMeta(USER_STATUS_META, r.status);
        const tag = (
          <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>
            {meta.label}
          </Tag>
        );
        if (r.status_reason) {
          return (
            <Tooltip title={`Lý do: ${r.status_reason}`}>
              <Space direction="vertical" size={2}>
                {tag}
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 11, maxWidth: 135 }}
                  ellipsis
                >
                  {r.status_reason}
                </Typography.Text>
              </Space>
            </Tooltip>
          );
        }
        return tag;
      },
    },
    {
      title: 'Ngày tham gia',
      key: 'created_at',
      width: 155,
      render: (_, r) => (
        <div style={{ lineHeight: 1.4 }}>
          <div style={{ fontSize: 13 }}>{formatVnDateTime(r.created_at)}</div>
          <div style={{ fontSize: 11, color: '#6b7280' }}>{getDaysActive(r.created_at)} ngày</div>
        </div>
      ),
    },
    {
      title: 'Đăng nhập gần nhất',
      key: 'last_login_at',
      width: 145,
      render: (_, r) =>
        r.last_login_at ? (
          <span style={{ fontSize: 13 }}>{formatVnDateTime(r.last_login_at)}</span>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Chưa ghi nhận
          </Typography.Text>
        ),
    },
    {
      title: 'Quy mô & Giao dịch',
      key: 'metrics',
      width: 185,
      render: (_, r) => (
        <div style={{ fontSize: 12, lineHeight: 1.55 }}>
          <div>
            <strong>{r.shop_count}</strong> cửa hàng · <strong>{r.linked_group_count}</strong> nhóm Zalo
          </div>
          <div style={{ color: '#4b5563' }}>
            {r.tx_in_count} GD vào ·{' '}
            <strong style={{ color: '#15803d' }}>{formatVnd(r.tx_in_amount)} đ</strong>
          </div>
        </div>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 210,
      fixed: 'right',
      render: (_, r) => {
        const isSelf = r.id === currentAdmin?.id;
        return (
          <Space size={4} wrap>
            <Tooltip title="Xem chi tiết">
              <Button size="small" icon={<EyeOutlined />} onClick={() => void handleOpenDetail(r)} />
            </Tooltip>
            <Tooltip title="Đổi gói / vai trò">
              <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(r)} />
            </Tooltip>
            {r.status === 'active' ? (
              <>
                <Tooltip title={isSelf ? 'Không thể tự khóa' : 'Khóa tài khoản'}>
                  <Button
                    size="small"
                    icon={<LockOutlined />}
                    disabled={isSelf}
                    onClick={() => openStatusModal(r, 'locked')}
                  />
                </Tooltip>
                <Tooltip title={isSelf ? 'Không thể tự hủy' : 'Hủy tài khoản'}>
                  <Button
                    size="small"
                    danger
                    icon={<StopOutlined />}
                    disabled={isSelf}
                    onClick={() => openStatusModal(r, 'cancelled')}
                  />
                </Tooltip>
              </>
            ) : r.status === 'locked' ? (
              <>
                <Tooltip title="Mở khóa tài khoản">
                  <Button
                    size="small"
                    type="primary"
                    ghost
                    icon={<UnlockOutlined />}
                    onClick={() => openStatusModal(r, 'active')}
                  />
                </Tooltip>
                <Tooltip title="Hủy tài khoản">
                  <Button
                    size="small"
                    danger
                    icon={<StopOutlined />}
                    disabled={isSelf}
                    onClick={() => openStatusModal(r, 'cancelled')}
                  />
                </Tooltip>
              </>
            ) : (
              <>
                <Tooltip title="Khôi phục tài khoản">
                  <Button
                    size="small"
                    type="primary"
                    ghost
                    icon={<RollbackOutlined />}
                    onClick={() => openStatusModal(r, 'active')}
                  />
                </Tooltip>
                {r.role !== 'admin' && !isSelf ? (
                  <Popconfirm
                    title="Xóa vĩnh viễn tài khoản?"
                    description="Toàn bộ cửa hàng, bot, nhóm và giao dịch của người dùng này sẽ bị xóa vĩnh viễn."
                    okText="Xóa vĩnh viễn"
                    cancelText="Hủy"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => void handleDeleteUser(r)}
                  >
                    <Tooltip title="Xóa vĩnh viễn">
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Tooltip>
                  </Popconfirm>
                ) : null}
              </>
            )}
          </Space>
        );
      },
    },
  ];

  const overviewTabContent = (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap size={12} style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap size={8}>
            <Segmented
              value={preset}
              options={[
                { label: '7 ngày', value: '7d' },
                { label: '30 ngày', value: '30d' },
                { label: '90 ngày', value: '90d' },
                { label: '365 ngày', value: '365d' },
              ]}
              onChange={(val) => {
                const next = val as PresetKey;
                setPreset(next);
                if (next !== 'custom') setOverviewRange(getPresetRange(next));
              }}
            />
            <DatePicker.RangePicker
              value={overviewRange}
              allowClear={false}
              format="DD/MM/YYYY"
              onChange={(dates) => {
                if (dates && dates[0] && dates[1]) {
                  setPreset('custom');
                  setOverviewRange([dates[0], dates[1]]);
                }
              }}
            />
          </Space>
          <Button icon={<ReloadOutlined />} onClick={() => void loadOverview()} loading={overviewLoading}>
            Làm mới
          </Button>
        </Space>
      </Card>

      <Spin spinning={overviewLoading}>
        {overview ? (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Row gutter={[12, 12]}>
              <Col xs={24} sm={12} lg={6}>
                <Card size="small">
                  <Statistic
                    title="Tổng người dùng"
                    value={overview.summary.totalUsers}
                    prefix={<TeamOutlined style={{ color: '#2563eb' }} />}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {overview.summary.activeUsers} hoạt động · {overview.summary.lockedUsers} khóa ·{' '}
                    {overview.summary.cancelledUsers} hủy
                  </Typography.Text>
                </Card>
              </Col>
              <Col xs={24} sm={12} lg={6}>
                <Card size="small">
                  <Statistic
                    title="Đăng ký mới trong kỳ"
                    value={overview.summary.newUsersInRange}
                    prefix={<UserOutlined style={{ color: '#16a34a' }} />}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {overview.summary.userGrowthPercent === null ? (
                      `Kỳ trước: ${overview.summary.prevNewUsers}`
                    ) : overview.summary.userGrowthPercent >= 0 ? (
                      <span style={{ color: '#15803d' }}>
                        <ArrowUpOutlined /> {overview.summary.userGrowthPercent}% so với kỳ trước
                      </span>
                    ) : (
                      <span style={{ color: '#dc2626' }}>
                        <ArrowDownOutlined /> {Math.abs(overview.summary.userGrowthPercent)}% so với kỳ trước
                      </span>
                    )}
                  </Typography.Text>
                </Card>
              </Col>
              <Col xs={24} sm={12} lg={6}>
                <Card size="small">
                  <Statistic
                    title="Cửa hàng / Bot Zalo"
                    value={overview.summary.totalShops}
                    suffix={<span style={{ fontSize: 14, color: '#6b7280' }}>cửa hàng</span>}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {overview.summary.totalBots} bot · {overview.summary.linkedGroups}/
                    {overview.summary.totalGroups} nhóm đã liên kết
                  </Typography.Text>
                </Card>
              </Col>
              <Col xs={24} sm={12} lg={6}>
                <Card size="small">
                  <Statistic
                    title="Tổng tiền vào trong kỳ"
                    value={formatVnd(overview.summary.totalInAmountInRange)}
                    suffix="đ"
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {overview.summary.totalTransactionsInRange} GD · Lũy kế:{' '}
                    {formatVnd(overview.summary.totalAllTimeInAmount)} đ
                  </Typography.Text>
                </Card>
              </Col>
            </Row>

            <Card size="small">
              <SectionTitle icon={<BarChartOutlined />} title="Chỉ số tỉ lệ sức khỏe hệ thống" />
              <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} lg={8} xl={4}>
                  <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4 }}>Tỉ lệ hoạt động</div>
                  <Progress percent={overview.ratios.activeRate} strokeColor="#16a34a" size="small" />
                </Col>
                <Col xs={24} sm={12} lg={8} xl={5}>
                  <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4 }}>Tỉ lệ tạo cửa hàng</div>
                  <Progress percent={overview.ratios.activationRate} strokeColor="#2563eb" size="small" />
                </Col>
                <Col xs={24} sm={12} lg={8} xl={5}>
                  <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4 }}>Tỉ lệ kết nối Bot Zalo</div>
                  <Progress percent={overview.ratios.zaloConnectedRate} strokeColor="#0891b2" size="small" />
                </Col>
                <Col xs={24} sm={12} lg={12} xl={5}>
                  <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4 }}>
                    Gửi Zalo thành công ({overview.summary.sentDeliveries}/
                    {overview.summary.sentDeliveries + overview.summary.failedDeliveries})
                  </div>
                  <Progress percent={overview.ratios.deliverySuccessRate} strokeColor="#15803d" size="small" />
                </Col>
                <Col xs={24} sm={12} lg={12} xl={5}>
                  <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4 }}>
                    Tỉ lệ khóa / hủy ({overview.ratios.lockedRate}% / {overview.ratios.cancelledRate}%)
                  </div>
                  <Progress percent={overview.ratios.churnRate} strokeColor="#dc2626" size="small" />
                </Col>
              </Row>
            </Card>

            <Row gutter={[16, 16]}>
              <Col xs={24} lg={14}>
                <Card size="small" title="Tăng trưởng người dùng theo ngày">
                  <div style={{ width: '100%', height: 290 }}>
                    <ResponsiveContainer>
                      <ComposedChart data={overview.dailySignups}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          allowDecimals={false}
                          tick={{ fontSize: 11 }}
                        />
                        <RechartsTooltip />
                        <Legend />
                        <Bar
                          yAxisId="left"
                          dataKey="newUsers"
                          name="Đăng ký mới"
                          fill="#2563eb"
                          radius={[3, 3, 0, 0]}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="cumulativeUsers"
                          name="Tổng tích lũy"
                          stroke="#16a34a"
                          strokeWidth={2}
                          dot={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </Col>
              <Col xs={24} md={12} lg={5}>
                <Card size="small" title="Phân bổ trạng thái">
                  {statusPieData.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                  ) : (
                    <div style={{ width: '100%', height: 290 }}>
                      <ResponsiveContainer>
                        <PieChart>
                          <Pie
                            data={statusPieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={78}
                            paddingAngle={2}
                          >
                            {statusPieData.map((entry) => (
                              <Cell key={entry.key} fill={STATUS_COLORS[entry.key] ?? '#6b7280'} />
                            ))}
                          </Pie>
                          <RechartsTooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </Col>
              <Col xs={24} md={12} lg={5}>
                <Card size="small" title="Phân bổ gói dịch vụ">
                  {planPieData.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                  ) : (
                    <div style={{ width: '100%', height: 290 }}>
                      <ResponsiveContainer>
                        <PieChart>
                          <Pie
                            data={planPieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={78}
                            paddingAngle={2}
                          >
                            {planPieData.map((entry) => (
                              <Cell key={entry.key} fill={PLAN_COLORS[entry.key] ?? '#6b7280'} />
                            ))}
                          </Pie>
                          <RechartsTooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </Col>
            </Row>

            <Row gutter={[16, 16]}>
              <Col xs={24} lg={15}>
                <Card size="small" title="Doanh nghiệp hoạt động tích cực nhất trong kỳ">
                  <Table
                    size="small"
                    rowKey="userId"
                    pagination={false}
                    scroll={{ x: 600 }}
                    dataSource={overview.topBusinesses}
                    locale={{ emptyText: 'Chưa có giao dịch trong khoảng thời gian đã chọn' }}
                    columns={[
                      {
                        title: 'Khách hàng / Doanh nghiệp',
                        key: 'biz',
                        render: (_, r) => (
                          <div style={{ lineHeight: 1.35 }}>
                            <div style={{ fontWeight: 600 }}>{r.businessName || r.name}</div>
                            <div style={{ fontSize: 12, color: '#6b7280' }}>{r.email}</div>
                          </div>
                        ),
                      },
                      { title: 'Cửa hàng', dataIndex: 'shopCount', align: 'right', width: 95 },
                      { title: 'Số GD', dataIndex: 'txCount', align: 'right', width: 85 },
                      {
                        title: 'Tổng tiền vào',
                        dataIndex: 'inAmount',
                        align: 'right',
                        width: 150,
                        render: (v: number) => (
                          <strong style={{ color: '#15803d' }}>{formatVnd(v)} đ</strong>
                        ),
                      },
                    ]}
                  />
                </Card>
              </Col>
              <Col xs={24} lg={9}>
                <Card size="small" title="Phân bổ giao dịch theo nguồn">
                  <Table
                    size="small"
                    rowKey="source"
                    pagination={false}
                    dataSource={overview.bySource}
                    locale={{ emptyText: 'Chưa có dữ liệu nguồn giao dịch' }}
                    columns={[
                      {
                        title: 'Nguồn',
                        dataIndex: 'source',
                        render: (src: string) => {
                          const meta = getMeta(SOURCE_META, src);
                          return <Tag color={meta.color}>{meta.label}</Tag>;
                        },
                      },
                      { title: 'Số GD', dataIndex: 'txCount', align: 'right' },
                      {
                        title: 'Tỉ trọng',
                        dataIndex: 'sharePercent',
                        align: 'right',
                        render: (v: number) => `${v}%`,
                      },
                    ]}
                  />
                </Card>
              </Col>
            </Row>
          </Space>
        ) : null}
      </Spin>
    </Space>
  );

  const usersTabContent = (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Row gutter={[10, 10]} align="middle">
          <Col xs={24} md={7}>
            <Input.Search
              allowClear
              placeholder="Tìm theo email, họ tên, SĐT, doanh nghiệp..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value) {
                  setSearch('');
                  setPage(1);
                }
              }}
              onSearch={(val) => {
                setSearch(val);
                setPage(1);
              }}
            />
          </Col>
          <Col xs={12} sm={8} md={3}>
            <Select
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'Mọi trạng thái', value: 'all' },
                { label: 'Đang hoạt động', value: 'active' },
                { label: 'Đang khóa', value: 'locked' },
                { label: 'Đã hủy', value: 'cancelled' },
              ]}
            />
          </Col>
          <Col xs={12} sm={8} md={3}>
            <Select
              style={{ width: '100%' }}
              value={planFilter}
              onChange={(v) => {
                setPlanFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'Mọi gói', value: 'all' },
                { label: 'Trải nghiệm', value: 'trial' },
                { label: 'Tiêu chuẩn', value: 'standard' },
                { label: 'Doanh nghiệp', value: 'enterprise' },
              ]}
            />
          </Col>
          <Col xs={12} sm={8} md={3}>
            <Select
              style={{ width: '100%' }}
              value={roleFilter}
              onChange={(v) => {
                setRoleFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'Mọi vai trò', value: 'all' },
                { label: 'Khách hàng', value: 'user' },
                { label: 'Quản trị viên', value: 'admin' },
              ]}
            />
          </Col>
          <Col xs={24} sm={16} md={6}>
            <DatePicker.RangePicker
              style={{ width: '100%' }}
              value={joinRange}
              format="DD/MM/YYYY"
              placeholder={['Tham gia từ', 'Đến ngày']}
              onChange={(dates) => {
                if (dates && dates[0] && dates[1]) {
                  setJoinRange([dates[0], dates[1]]);
                } else {
                  setJoinRange(null);
                }
                setPage(1);
              }}
            />
          </Col>
          <Col xs={12} sm={8} md={2} style={{ textAlign: 'right' }}>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => void loadUsers()}
              loading={usersLoading}
              style={{ width: '100%' }}
            >
              Tải lại
            </Button>
          </Col>
        </Row>
      </Card>

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table<AdminUserItem>
          rowKey="id"
          loading={usersLoading}
          dataSource={usersData?.items ?? []}
          columns={userColumns}
          scroll={{ x: 1200 }}
          pagination={{
            current: page,
            pageSize,
            total: usersData?.total ?? 0,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} tài khoản`,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
          }}
        />
      </Card>
    </Space>
  );

  const settingsTabContent = (
    <Spin spinning={settingsLoading}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card size="small">
            <SectionTitle
              icon={<AppleOutlined />}
              title="Liên kết iCloud Shortcut mẫu (Cài 1 chạm cho iPhone)"
            />
            <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
              Apple chặn tải file <code>.shortcut</code> chưa ký số trực tiếp từ web. Hãy tạo{' '}
              <strong>1 Phím tắt mẫu duy nhất</strong> trên iPhone của 3DO TECH, sao chép liên kết
              iCloud rồi dán vào đây — toàn bộ cửa hàng sẽ tự động hiện mã QR và nút cài 1 chạm.
            </Typography.Paragraph>

            <Form form={settingsForm} layout="vertical">
              <Form.Item
                name="ios_shortcut_icloud_url"
                label="Liên kết iCloud Shortcut"
                rules={[
                  {
                    pattern:
                      /^(?:https:\/\/(?:www\.)?icloud\.com\/shortcuts\/[A-Za-z0-9_-]{8,128}\/?)?$/,
                    message: 'Liên kết phải có dạng https://www.icloud.com/shortcuts/<mã>',
                  },
                ]}
              >
                <Input
                  allowClear
                  placeholder="https://www.icloud.com/shortcuts/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                />
              </Form.Item>
              <Space>
                <Button
                  type="primary"
                  icon={<SaveOutlined />}
                  loading={settingsSaving}
                  onClick={() => void handleSaveSettings()}
                >
                  Lưu cấu hình
                </Button>
                <Button icon={<ReloadOutlined />} onClick={() => void loadSettings()}>
                  Tải lại
                </Button>
              </Space>
            </Form>

            <div style={{ marginTop: 20 }}>
              <SectionTitle icon={<HistoryOutlined />} title="Checklist 5 bước tạo Phím tắt mẫu (chỉ làm 1 lần)" />
              <Steps
                direction="vertical"
                size="small"
                current={-1}
                items={[
                  {
                    title: 'Tạo Phím tắt mới tên "3DO Money"',
                    status: 'process',
                    description: 'Mở app Phím tắt (Shortcuts) trên iPhone → bấm dấu + → đặt tên là 3DO Money.',
                  },
                  {
                    title: 'Nhận dữ liệu từ Thông báo (Shortcut Input)',
                    status: 'process',
                    description:
                      'Thêm action "Lấy nội dung của URL" (Get Contents of URL) → Method: POST.',
                  },
                  {
                    title: 'Điền URL máy chủ 3DO Money',
                    status: 'process',
                    description: (
                      <span>
                        URL: <code>{window.location.origin}/api/ingest/ios</code> (gắn cố định để khách
                        chỉ cần dán 1 ô duy nhất).
                      </span>
                    ),
                  },
                  {
                    title: 'Cấu hình Header & Body JSON',
                    status: 'process',
                    description:
                      'Headers: CHỈ thêm duy nhất x-api-key = "Dán Mã kết nối từ trang 3DO Money" (KHÔNG thêm Content-Type vì chế độ JSON tự gửi, tránh trùng header HTTP/2). Body (JSON): {"body": [Shortcut Input], "app": "iOS Shortcut"}. Nên thêm action "Hiển thị thông báo" in ra kết quả để khách test dễ hơn.',
                  },
                  {
                    title: 'Bật Import Question & Chia sẻ link iCloud',
                    status: 'process',
                    description:
                      'Bấm biểu tượng (i) → Thiết lập (Setup) → Thêm câu hỏi (Add New Question) trỏ vào ô giá trị x-api-key → xong bấm Chia sẻ → Sao chép liên kết iCloud và dán vào ô bên trên.',
                  },
                ]}
              />
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="Xem trước mã QR cài nhanh">
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 240,
                gap: 12,
                textAlign: 'center',
              }}
            >
              {savedShortcutUrl ? (
                <>
                  <QRCode value={savedShortcutUrl} size={180} bordered={false} />
                  <Typography.Text type="secondary" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                    {savedShortcutUrl}
                  </Typography.Text>
                  <Tag color="success">Đang áp dụng cho toàn bộ cửa hàng</Tag>
                </>
              ) : (
                <Empty description="Chưa cấu hình liên kết iCloud Shortcut" />
              )}
            </div>
          </Card>
        </Col>
      </Row>
    </Spin>
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Quản trị hệ thống 3DO Money
          </Typography.Title>
          <Typography.Text type="secondary">
            Theo dõi thống kê toàn hệ thống, tỉ lệ kích hoạt, quản lý tài khoản, khóa/mở khóa và hủy/khôi phục.
          </Typography.Text>
        </div>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'overview' | 'users' | 'settings')}
        items={[
          {
            key: 'overview',
            label: 'Thống kê & Tỉ lệ hệ thống',
            children: overviewTabContent,
          },
          {
            key: 'users',
            label: 'Quản lý người dùng',
            children: usersTabContent,
          },
          {
            key: 'settings',
            label: 'Cấu hình cài đặt nhanh (iOS)',
            children: settingsTabContent,
          },
        ]}
      />

      <Drawer
        title="Chi tiết tài khoản người dùng"
        width={640}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
      >
        <Spin spinning={detailLoading}>
          {detail ? (
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
                <Descriptions.Item label="Họ và tên">{detail.user.name || '—'}</Descriptions.Item>
                <Descriptions.Item label="Email">{detail.user.email}</Descriptions.Item>
                <Descriptions.Item label="Số điện thoại">{detail.user.phone || '—'}</Descriptions.Item>
                <Descriptions.Item label="Doanh nghiệp">
                  {detail.user.business_name || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Vai trò">
                  <Tag color={getMeta(USER_ROLE_META, detail.user.role).color}>
                    {getMeta(USER_ROLE_META, detail.user.role).label}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Gói dịch vụ">
                  <Tag color={getMeta(PLAN_META, detail.user.plan).color}>
                    {getMeta(PLAN_META, detail.user.plan).label}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Trạng thái">
                  <Tag color={getMeta(USER_STATUS_META, detail.user.status).color}>
                    {getMeta(USER_STATUS_META, detail.user.status).label}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Ngày tham gia">
                  {formatVnDateTime(detail.user.created_at)} ({getDaysActive(detail.user.created_at)} ngày)
                </Descriptions.Item>
                <Descriptions.Item label="Đăng nhập cuối" span={2}>
                  {detail.user.last_login_at ? formatVnDateTime(detail.user.last_login_at) : 'Chưa ghi nhận'}
                </Descriptions.Item>
                {detail.user.status_reason ? (
                  <Descriptions.Item label="Lý do khóa/hủy" span={2}>
                    {detail.user.status_reason}
                  </Descriptions.Item>
                ) : null}
              </Descriptions>

              <div>
                <SectionTitle icon={<ShopOutlined />} title={`Cửa hàng đang quản lý (${detail.shops.length})`} />
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  scroll={{ x: 500 }}
                  dataSource={detail.shops}
                  locale={{ emptyText: 'Người dùng chưa tạo cửa hàng nào' }}
                  columns={[
                    { title: 'Tên cửa hàng', dataIndex: 'name' },
                    { title: 'Bot', dataIndex: 'bot_count', align: 'right', width: 65 },
                    { title: 'Nhóm', dataIndex: 'group_count', align: 'right', width: 65 },
                    { title: 'GD', dataIndex: 'tx_count', align: 'right', width: 65 },
                    {
                      title: 'Tiền vào',
                      dataIndex: 'in_amount',
                      align: 'right',
                      render: (v: number) => `${formatVnd(v)} đ`,
                    },
                  ]}
                />
              </div>

              <div>
                <SectionTitle icon={<HistoryOutlined />} title="Nhật ký hoạt động gần đây (20 bản ghi)" />
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  scroll={{ x: 500 }}
                  dataSource={detail.auditLogs}
                  locale={{ emptyText: 'Chưa có nhật ký' }}
                  columns={[
                    {
                      title: 'Hành động',
                      dataIndex: 'action',
                      render: (act: string) => {
                        const meta = getMeta(AUDIT_ACTION_META, act);
                        return <Tag color={meta.color}>{meta.label}</Tag>;
                      },
                    },
                    { title: 'IP', dataIndex: 'ip', width: 120 },
                    {
                      title: 'Thời gian',
                      dataIndex: 'created_at',
                      width: 150,
                      render: (v: string) => formatVnDateTime(v),
                    },
                  ]}
                />
              </div>
            </Space>
          ) : null}
        </Spin>
      </Drawer>

      <Modal
        open={statusModal.open}
        title={
          statusModal.nextStatus === 'locked'
            ? 'Khóa tài khoản người dùng'
            : statusModal.nextStatus === 'cancelled'
              ? 'Hủy tài khoản người dùng'
              : 'Kích hoạt / Khôi phục tài khoản'
        }
        okText={
          statusModal.nextStatus === 'locked'
            ? 'Xác nhận khóa'
            : statusModal.nextStatus === 'cancelled'
              ? 'Xác nhận hủy'
              : 'Kích hoạt lại'
        }
        okButtonProps={{ danger: statusModal.nextStatus !== 'active' }}
        confirmLoading={statusSubmitting}
        onOk={() => void handleSubmitStatus()}
        onCancel={() => setStatusModal({ open: false, target: null, nextStatus: 'locked' })}
      >
        {statusModal.target ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Alert
              type={statusModal.nextStatus === 'active' ? 'info' : 'warning'}
              showIcon
              message={
                statusModal.nextStatus === 'active'
                  ? `Tài khoản ${statusModal.target.email} sẽ được mở lại và có thể đăng nhập bình thường.`
                  : `Toàn bộ phiên đăng nhập hiện tại của ${statusModal.target.email} sẽ bị thu hồi ngay lập tức.`
              }
            />
            {statusModal.nextStatus !== 'active' ? (
              <Form form={statusForm} layout="vertical">
                <Form.Item
                  name="reason"
                  label="Lý do thực hiện"
                  rules={[
                    { required: true, message: 'Vui lòng nhập lý do' },
                    { min: 3, message: 'Lý do tối thiểu 3 ký tự' },
                  ]}
                >
                  <Input.TextArea
                    rows={3}
                    maxLength={300}
                    showCount
                    placeholder="VD: Phát hiện truy cập bất thường, khách hàng yêu cầu hủy tài khoản..."
                  />
                </Form.Item>
              </Form>
            ) : null}
          </Space>
        ) : null}
      </Modal>

      <Modal
        open={editModal.open}
        title="Cập nhật gói dịch vụ & vai trò"
        okText="Lưu thay đổi"
        confirmLoading={editSubmitting}
        onOk={() => void handleSubmitEdit()}
        onCancel={() => setEditModal({ open: false, target: null })}
      >
        {editModal.target ? (
          <Form form={editForm} layout="vertical">
            <Typography.Paragraph type="secondary">
              Tài khoản: <strong>{editModal.target.email}</strong>
            </Typography.Paragraph>
            <Form.Item name="plan" label="Gói dịch vụ" rules={[{ required: true }]}>
              <Select
                options={[
                  { label: 'Trải nghiệm miễn phí', value: 'trial' },
                  { label: 'Tiêu chuẩn', value: 'standard' },
                  { label: 'Doanh nghiệp', value: 'enterprise' },
                ]}
              />
            </Form.Item>
            <Form.Item name="role" label="Vai trò hệ thống" rules={[{ required: true }]}>
              <Select
                disabled={editModal.target.id === currentAdmin?.id}
                options={[
                  { label: 'Khách hàng', value: 'user' },
                  { label: 'Quản trị viên (Admin)', value: 'admin' },
                ]}
              />
            </Form.Item>
          </Form>
        ) : null}
      </Modal>
    </Space>
  );
}
