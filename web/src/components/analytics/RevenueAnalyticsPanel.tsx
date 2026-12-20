import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  BankOutlined,
  BarChartOutlined,
  ClockCircleOutlined,
  PieChartOutlined,
  ReloadOutlined,
  ShopOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../api/client';
import type { AnalyticsData, MaskedShop } from '../../types';
import { formatVnd } from '../../utils/format';
import { getMeta, SOURCE_META } from '../../utils/labels';
import { SectionTitle } from '../SectionTitle';

interface Props {
  lockedShopId?: string;
  shops?: MaskedShop[];
  showShopSelector?: boolean;
}

type PresetKey = 'today' | '7d' | '14d' | '30d' | 'month' | 'custom';

const SOURCE_COLORS = ['#1d4ed8', '#16a34a', '#0891b2', '#7c3aed', '#6b7280'];

function formatCompactVnd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}tỷ`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${value}`;
}

function getPresetRange(preset: Exclude<PresetKey, 'custom'>): [Dayjs, Dayjs] {
  const today = dayjs();
  if (preset === 'today') return [today, today];
  if (preset === '7d') return [today.subtract(6, 'day'), today];
  if (preset === '14d') return [today.subtract(13, 'day'), today];
  if (preset === '30d') return [today.subtract(29, 'day'), today];
  return [today.startOf('month'), today];
}

export function RevenueAnalyticsPanel({
  lockedShopId,
  shops = [],
  showShopSelector = false,
}: Props) {
  const [preset, setPreset] = useState<PresetKey>('14d');
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => getPresetRange('14d'));
  const [shopId, setShopId] = useState<string>(lockedShopId ?? '');
  const [source, setSource] = useState<string>('');
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const effectiveShopId = lockedShopId ?? shopId;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        from: range[0].format('YYYY-MM-DD'),
        to: range[1].format('YYYY-MM-DD'),
      });
      if (effectiveShopId) qs.set('shopId', effectiveShopId);
      if (source) qs.set('source', source);

      const res = await apiRequest<AnalyticsData>(`/api/analytics?${qs.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [range, effectiveShopId, source]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePresetChange = (val: PresetKey) => {
    setPreset(val);
    if (val !== 'custom') {
      setRange(getPresetRange(val));
    }
  };

  const summary = data?.summary;
  const hasAnyTx = (summary?.inCount ?? 0) + (summary?.outCount ?? 0) > 0;
  const showByShop = !effectiveShopId;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* Filter Toolbar */}
      <Card size="small">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <Space wrap size={8}>
            <Segmented
              value={preset === 'custom' ? undefined : preset}
              onChange={(v) => handlePresetChange(v as PresetKey)}
              options={[
                { label: 'Hôm nay', value: 'today' },
                { label: '7 ngày', value: '7d' },
                { label: '14 ngày', value: '14d' },
                { label: '30 ngày', value: '30d' },
                { label: 'Tháng này', value: 'month' },
              ]}
            />
            <DatePicker.RangePicker
              allowClear={false}
              format="DD/MM/YYYY"
              value={range}
              onChange={(vals) => {
                if (vals && vals[0] && vals[1]) {
                  setPreset('custom');
                  setRange([vals[0], vals[1]]);
                }
              }}
            />
          </Space>

          <Space wrap size={8}>
            {showShopSelector && !lockedShopId ? (
              <Select
                value={shopId}
                style={{ width: 200, maxWidth: '100%' }}
                onChange={setShopId}
                options={[
                  { label: 'Tất cả cửa hàng', value: '' },
                  ...shops.map((s) => ({ label: s.name, value: s.id })),
                ]}
              />
            ) : null}
            <Select
              value={source}
              style={{ width: 155, maxWidth: '100%' }}
              onChange={setSource}
              options={[
                { label: 'Tất cả nguồn', value: '' },
                { label: 'iOS Shortcuts', value: 'ios_shortcut' },
                { label: 'Android', value: 'android' },
                { label: 'SePay', value: 'sepay' },
                { label: 'Casso', value: 'casso' },
              ]}
            />
            <Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
              Làm mới
            </Button>
          </Space>
        </div>
      </Card>

      {/* KPI Row */}
      <Row gutter={[14, 14]}>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Tổng tiền vào"
              value={summary?.totalInAmount ?? 0}
              formatter={(v) => `+${formatVnd(Number(v))} đ`}
              valueStyle={{ color: '#16a34a', fontWeight: 700, fontSize: 21 }}
            />
            <Space size={6} style={{ marginTop: 4 }} wrap>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {summary?.inCount ?? 0} giao dịch
              </Typography.Text>
              {summary?.growthPercent !== null && summary?.growthPercent !== undefined ? (
                <Tag
                  color={summary.growthPercent >= 0 ? 'success' : 'error'}
                  style={{ margin: 0, fontSize: 11 }}
                  icon={summary.growthPercent >= 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                >
                  {Math.abs(summary.growthPercent)}%
                </Tag>
              ) : null}
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Thu ròng (Vào - Ra)"
              value={summary?.netAmount ?? 0}
              formatter={(v) => {
                const n = Number(v);
                return `${n >= 0 ? '+' : '-'}${formatVnd(n)} đ`;
              }}
              valueStyle={{ color: '#111827', fontWeight: 700, fontSize: 21 }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Tiền ra: -{formatVnd(summary?.totalOutAmount ?? 0)} đ ({summary?.outCount ?? 0} GD)
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Trung bình / giao dịch vào"
              value={summary?.avgInAmount ?? 0}
              formatter={(v) => `${formatVnd(Number(v))} đ`}
              valueStyle={{ color: '#1d4ed8', fontWeight: 700, fontSize: 21 }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {summary?.activeDays ?? 0} ngày có phát sinh
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" loading={loading}>
            <Statistic
              title="Kỳ đối chiếu liền trước"
              value={summary?.prevInAmount ?? 0}
              formatter={(v) => `+${formatVnd(Number(v))} đ`}
              valueStyle={{ color: '#4b5563', fontWeight: 700, fontSize: 21 }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {data?.dailySeries.length ?? 0} ngày đang xem
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      {/* Main Revenue Chart */}
      <Card size="small">
        <SectionTitle
          icon={<BarChartOutlined />}
          title={`Biểu đồ biến động doanh thu theo ngày (${range[0].format('DD/MM/YYYY')} – ${range[1].format('DD/MM/YYYY')})`}
          extra={
            <Segmented
              size="small"
              value={chartType}
              onChange={(v) => setChartType(v as 'bar' | 'area')}
              options={[
                { label: 'Cột', value: 'bar' },
                { label: 'Miền', value: 'area' },
              ]}
            />
          }
        />

        {loading && !data ? (
          <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin />
          </div>
        ) : !hasAnyTx ? (
          <div style={{ padding: '40px 0' }}>
            <Empty description="Chưa có dữ liệu giao dịch trong khoảng thời gian đã chọn" />
          </div>
        ) : (
          <div style={{ width: '100%', height: 310 }}>
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={data!.dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6b7280' }} />
                  <YAxis
                    tickFormatter={formatCompactVnd}
                    tick={{ fontSize: 12, fill: '#6b7280' }}
                    width={62}
                  />
                  <Tooltip
                    formatter={(val: number, name: string) => [`${formatVnd(Number(val))} đ`, name]}
                    labelFormatter={(lbl, payload) => {
                      const d = payload?.[0]?.payload as { date?: string; inCount?: number; outCount?: number } | undefined;
                      if (!d?.date) return String(lbl);
                      const [y, m, day] = d.date.split('-');
                      return `Ngày ${day}/${m}/${y} (${d.inCount ?? 0} vào · ${d.outCount ?? 0} ra)`;
                    }}
                    contentStyle={{
                      borderRadius: 6,
                      borderColor: '#e5e7eb',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="inAmount" name="Tiền vào" fill="#16a34a" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="outAmount" name="Tiền ra" fill="#dc2626" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              ) : (
                <AreaChart data={data!.dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6b7280' }} />
                  <YAxis
                    tickFormatter={formatCompactVnd}
                    tick={{ fontSize: 12, fill: '#6b7280' }}
                    width={62}
                  />
                  <Tooltip
                    formatter={(val: number, name: string) => [`${formatVnd(Number(val))} đ`, name]}
                    labelFormatter={(lbl, payload) => {
                      const d = payload?.[0]?.payload as { date?: string; inCount?: number; outCount?: number } | undefined;
                      if (!d?.date) return String(lbl);
                      const [y, m, day] = d.date.split('-');
                      return `Ngày ${day}/${m}/${y} (${d.inCount ?? 0} vào · ${d.outCount ?? 0} ra)`;
                    }}
                    contentStyle={{
                      borderRadius: 6,
                      borderColor: '#e5e7eb',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="inAmount"
                    name="Tiền vào"
                    stroke="#16a34a"
                    strokeWidth={2}
                    fill="#dcfce7"
                  />
                  <Area
                    type="monotone"
                    dataKey="outAmount"
                    name="Tiền ra"
                    stroke="#dc2626"
                    strokeWidth={2}
                    fill="#fee2e2"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Breakdown Row */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={13}>
          <Card size="small" style={{ height: '100%' }}>
            <SectionTitle
              icon={showByShop ? <ShopOutlined /> : <BankOutlined />}
              title={showByShop ? 'Doanh thu theo cửa hàng' : 'Doanh thu theo ngân hàng'}
            />
            {showByShop ? (
              (data?.byShop ?? []).length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
              ) : (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <div style={{ width: '100%', height: Math.max(160, (data?.byShop.length ?? 1) * 44) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data!.byShop.slice(0, 8)}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                        <XAxis type="number" tickFormatter={formatCompactVnd} tick={{ fontSize: 11, fill: '#6b7280' }} />
                        <YAxis
                          type="category"
                          dataKey="shopName"
                          width={120}
                          tick={{ fontSize: 12, fill: '#111827' }}
                        />
                        <Tooltip
                          formatter={(val: number) => [`+${formatVnd(Number(val))} đ`, 'Tiền vào']}
                          contentStyle={{ borderRadius: 6, borderColor: '#e5e7eb', fontSize: 12 }}
                        />
                        <Bar dataKey="inAmount" fill="#b91c1c" radius={[0, 4, 4, 0]} barSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <Table
                    size="small"
                    rowKey="shopId"
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                    dataSource={data!.byShop}
                    columns={[
                      { title: 'Cửa hàng', dataIndex: 'shopName' },
                      {
                        title: 'Tiền vào',
                        dataIndex: 'inAmount',
                        render: (v: number) => (
                          <Typography.Text strong style={{ color: '#16a34a' }}>
                            +{formatVnd(v)} đ
                          </Typography.Text>
                        ),
                      },
                      { title: 'Số GD', dataIndex: 'inCount', width: 80 },
                      { title: 'Tỷ trọng', dataIndex: 'sharePercent', width: 90, render: (v: number) => `${v}%` },
                    ]}
                  />
                </Space>
              )
            ) : (data?.byBank ?? []).length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
            ) : (
              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                <div style={{ width: '100%', height: Math.max(160, (data?.byBank.length ?? 1) * 44) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data!.byBank.slice(0, 8)}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                      <XAxis type="number" tickFormatter={formatCompactVnd} tick={{ fontSize: 11, fill: '#6b7280' }} />
                      <YAxis
                        type="category"
                        dataKey="bankName"
                        width={110}
                        tick={{ fontSize: 12, fill: '#111827' }}
                      />
                      <Tooltip
                        formatter={(val: number) => [`+${formatVnd(Number(val))} đ`, 'Tiền vào']}
                        contentStyle={{ borderRadius: 6, borderColor: '#e5e7eb', fontSize: 12 }}
                      />
                      <Bar dataKey="inAmount" fill="#1d4ed8" radius={[0, 4, 4, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <Table
                  size="small"
                  rowKey="bankName"
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  dataSource={data!.byBank}
                  columns={[
                    { title: 'Ngân hàng', dataIndex: 'bankName' },
                    {
                      title: 'Tiền vào',
                      dataIndex: 'inAmount',
                      render: (v: number) => (
                        <Typography.Text strong style={{ color: '#16a34a' }}>
                          +{formatVnd(v)} đ
                        </Typography.Text>
                      ),
                    },
                    { title: 'Số GD', dataIndex: 'inCount', width: 80 },
                    { title: 'Tỷ trọng', dataIndex: 'sharePercent', width: 90, render: (v: number) => `${v}%` },
                  ]}
                />
              </Space>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={11}>
          <Card size="small" style={{ height: '100%' }}>
            <Tabs
              size="small"
              items={[
                {
                  key: 'source',
                  label: (
                    <span>
                      <PieChartOutlined /> Theo nguồn kết nối
                    </span>
                  ),
                  children:
                    (data?.bySource ?? []).length === 0 ? (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                    ) : (
                      <Space direction="vertical" size={12} style={{ width: '100%' }}>
                        <div style={{ width: '100%', height: 220 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={data!.bySource.map((s) => ({
                                  ...s,
                                  name: getMeta(SOURCE_META, s.source).label,
                                }))}
                                dataKey="inAmount"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={54}
                                outerRadius={84}
                                paddingAngle={2}
                              >
                                {data!.bySource.map((entry, idx) => (
                                  <Cell
                                    key={entry.source}
                                    fill={SOURCE_COLORS[idx % SOURCE_COLORS.length]}
                                  />
                                ))}
                              </Pie>
                              <Tooltip
                                formatter={(val: number, name: string) => [`+${formatVnd(Number(val))} đ`, name]}
                                contentStyle={{ borderRadius: 6, borderColor: '#e5e7eb', fontSize: 12 }}
                              />
                              <Legend wrapperStyle={{ fontSize: 12 }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <Table
                          size="small"
                          rowKey="source"
                          pagination={false}
                          dataSource={data!.bySource}
                          columns={[
                            {
                              title: 'Nguồn',
                              dataIndex: 'source',
                              render: (v: string) => {
                                const m = getMeta(SOURCE_META, v);
                                return <Tag color={m.color}>{m.label}</Tag>;
                              },
                            },
                            {
                              title: 'Tiền vào',
                              dataIndex: 'inAmount',
                              render: (v: number) => `+${formatVnd(v)} đ`,
                            },
                            {
                              title: 'Tỷ trọng',
                              dataIndex: 'sharePercent',
                              width: 85,
                              render: (v: number) => `${v}%`,
                            },
                          ]}
                        />
                      </Space>
                    ),
                },
                {
                  key: 'hour',
                  label: (
                    <span>
                      <ClockCircleOutlined /> Theo khung giờ
                    </span>
                  ),
                  children: !hasAnyTx ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                  ) : (
                    <div style={{ width: '100%', height: 280 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data!.byHour} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                          <XAxis dataKey="hour" tick={{ fontSize: 10, fill: '#6b7280' }} interval={2} />
                          <YAxis tickFormatter={formatCompactVnd} tick={{ fontSize: 11, fill: '#6b7280' }} width={52} />
                          <Tooltip
                            formatter={(val: number) => [`+${formatVnd(Number(val))} đ`, 'Tiền vào']}
                            contentStyle={{ borderRadius: 6, borderColor: '#e5e7eb', fontSize: 12 }}
                          />
                          <Bar dataKey="inAmount" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </Space>
  );
}
