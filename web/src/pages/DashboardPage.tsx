import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import {
  ArrowRightOutlined,
  DollarOutlined,
  ReloadOutlined,
  RobotOutlined,
  ShopOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { RevenueAnalyticsPanel } from '../components/analytics/RevenueAnalyticsPanel';
import { SectionTitle } from '../components/SectionTitle';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import type { MaskedShop, OverviewData, TransactionDto } from '../types';
import { formatVnDateTime, formatVnd, maskAccount } from '../utils/format';
import { getMeta, SOURCE_META } from '../utils/labels';

export function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewData | null>(null);
  const [shops, setShops] = useState<MaskedShop[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const [overview, shopList] = await Promise.all([
        apiRequest<OverviewData>('/api/overview'),
        apiRequest<MaskedShop[]>('/api/shops'),
      ]);
      setData(overview);
      setShops(shopList);
    } catch {
      // Ignore transient errors during background polling
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useAutoRefresh(() => load(true), 10000, true);

  const stats = data?.stats;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Doanh thu ghi nhận hôm nay"
              value={stats?.todayInAmount ?? 0}
              formatter={(v) => `+${formatVnd(Number(v))} đ`}
              valueStyle={{ color: '#16a34a', fontWeight: 700 }}
              prefix={<DollarOutlined />}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stats?.todayInCount ?? 0} giao dịch tiền vào
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Cửa hàng đang quản lý"
              value={stats?.totalShops ?? 0}
              prefix={<ShopOutlined />}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stats?.activeShops ?? 0} đang hoạt động
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Bot Zalo đã kết nối"
              value={stats?.totalBots ?? 0}
              prefix={<RobotOutlined />}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Mã hóa khóa AES-256-GCM
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Nhóm Zalo nhận thông báo"
              value={stats?.totalGroups ?? 0}
              prefix={<TeamOutlined />}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stats?.unlinkedGroups ?? 0} nhóm chờ liên kết
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      <RevenueAnalyticsPanel shops={shops} showShopSelector />

      {(data?.alerts ?? []).length > 0 ? (
        <Card size="small">
          <SectionTitle icon={<ShopOutlined />} title="Cảnh báo vận hành cần xử lý" />
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            {data!.alerts.map((a) => (
              <Alert
                key={a.id}
                type={a.type}
                showIcon
                message={a.title}
                description={a.description}
                action={
                  <Button size="small" onClick={() => navigate(`/shops/${a.shopId}`)}>
                    Mở cửa hàng
                  </Button>
                }
              />
            ))}
          </Space>
        </Card>
      ) : null}

      <Card size="small">
        <SectionTitle
          icon={<DollarOutlined />}
          title="Giao dịch gần nhất"
          extra={
            <Space wrap>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
                Làm mới
              </Button>
              <Button type="primary" size="small" icon={<ArrowRightOutlined />} onClick={() => navigate('/shops')}>
                Quản lý cửa hàng
              </Button>
            </Space>
          }
        />
        <Table<TransactionDto>
          size="small"
          rowKey="id"
          loading={loading}
          pagination={false}
          scroll={{ x: 'max-content' }}
          dataSource={data?.recentTransactions ?? []}
          locale={{ emptyText: 'Chưa có giao dịch nào được ghi nhận.' }}
          columns={[
            {
              title: 'Thời gian',
              dataIndex: 'occurred_at',
              width: 145,
              render: (v: string) => formatVnDateTime(v),
            },
            {
              title: 'Cửa hàng',
              dataIndex: 'shop_name',
              render: (v: string, row) => (
                <a onClick={() => navigate(`/shops/${row.shop_id}`)}>{v}</a>
              ),
            },
            {
              title: 'Ngân hàng / Tài khoản',
              render: (_, row) => (
                <span>
                  <Typography.Text strong>{row.bank_name}</Typography.Text> {maskAccount(row.account_number)}
                </span>
              ),
            },
            {
              title: 'Số tiền',
              dataIndex: 'amount',
              render: (v: number, row) => (
                <Typography.Text strong style={{ color: row.direction === 'in' ? '#16a34a' : '#dc2626' }}>
                  {row.direction === 'in' ? '+' : '-'}
                  {formatVnd(v)} đ
                </Typography.Text>
              ),
            },
            {
              title: 'Nội dung',
              dataIndex: 'content',
              render: (v: string | null) => v || <Typography.Text type="secondary">Không có nội dung</Typography.Text>,
            },
            {
              title: 'Nguồn',
              dataIndex: 'source',
              render: (v: string) => {
                const m = getMeta(SOURCE_META, v);
                return <Tag color={m.color}>{m.label}</Tag>;
              },
            },
          ]}
        />
      </Card>
    </Space>
  );
}
