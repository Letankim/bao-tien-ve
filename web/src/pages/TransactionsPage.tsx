import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import { HistoryOutlined, ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { SectionTitle } from '../components/SectionTitle';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import type { MaskedShop, TransactionDto } from '../types';
import { formatVnDateTime, formatVnd, maskAccount } from '../utils/format';
import { getMeta, SOURCE_META } from '../utils/labels';

export function TransactionsPage() {
  const navigate = useNavigate();
  const [shops, setShops] = useState<MaskedShop[]>([]);
  const [items, setItems] = useState<TransactionDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [shopId, setShopId] = useState('');
  const [direction, setDirection] = useState('');
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    void apiRequest<MaskedShop[]>('/api/shops').then(setShops).catch(() => {});
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (shopId) qs.set('shopId', shopId);
      if (direction) qs.set('direction', direction);
      if (source) qs.set('source', source);
      if (q.trim()) qs.set('q', q.trim());

      const res = await apiRequest<{ items: TransactionDto[]; total: number }>(
        `/api/transactions?${qs.toString()}`,
      );
      setItems(res.items);
      setTotal(res.total);
    } catch {
      // Ignore transient errors during background polling
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [page, pageSize, shopId, direction, source, q]);

  useEffect(() => {
    void load();
  }, [load]);

  useAutoRefresh(() => load(true), 5000, autoRefresh && page === 1);

  return (
    <Card size="small">
      <SectionTitle
        icon={<HistoryOutlined />}
        title="Tra cứu giao dịch toàn hệ thống"
        extra={
          <Space size={10} wrap>
            <Space size={6}>
              <Switch size="small" checked={autoRefresh} onChange={setAutoRefresh} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Realtime (5s)
              </Typography.Text>
            </Space>
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
              Làm mới
            </Button>
          </Space>
        }
      />

      <Space wrap style={{ marginBottom: 14 }}>
        <Input.Search
          allowClear
          placeholder="Tìm nội dung, ngân hàng, số TK..."
          style={{ width: 250 }}
          onSearch={(val) => {
            setPage(1);
            setQ(val);
          }}
        />
        <Select
          value={shopId}
          style={{ width: 200 }}
          onChange={(v) => {
            setPage(1);
            setShopId(v);
          }}
          options={[
            { label: 'Tất cả cửa hàng', value: '' },
            ...shops.map((s) => ({ label: s.name, value: s.id })),
          ]}
        />
        <Select
          value={direction}
          style={{ width: 140 }}
          onChange={(v) => {
            setPage(1);
            setDirection(v);
          }}
          options={[
            { label: 'Tất cả chiều', value: '' },
            { label: 'Tiền vào (+)', value: 'in' },
            { label: 'Tiền ra (-)', value: 'out' },
          ]}
        />
        <Select
          value={source}
          style={{ width: 160 }}
          onChange={(v) => {
            setPage(1);
            setSource(v);
          }}
          options={[
            { label: 'Tất cả nguồn', value: '' },
            { label: 'iOS 27 Shortcut', value: 'ios_shortcut' },
            { label: 'Android (MacroDroid)', value: 'android' },
            { label: 'SePay', value: 'sepay' },
            { label: 'Casso', value: 'casso' },
          ]}
        />
      </Space>

      <Table<TransactionDto>
        size="small"
        rowKey="id"
        loading={loading}
        scroll={{ x: 'max-content' }}
        dataSource={items}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (p, ps) => {
            setPage(p);
            setPageSize(ps);
          },
        }}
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
            title: 'Ngân hàng / TK',
            render: (_, row) => (
              <div>
                <Typography.Text strong>{row.bank_name}</Typography.Text> {maskAccount(row.account_number)}
                {row.va_label || row.va_code ? (
                  <div style={{ fontSize: 12, color: '#6b7280' }}>{row.va_label ?? row.va_code}</div>
                ) : null}
              </div>
            ),
          },
          {
            title: 'Số tiền',
            dataIndex: 'amount',
            width: 140,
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
            render: (v: string | null) => v || <Typography.Text type="secondary">(Trống)</Typography.Text>,
          },
          {
            title: 'Nguồn',
            dataIndex: 'source',
            width: 130,
            render: (v: string) => {
              const sm = getMeta(SOURCE_META, v);
              return <Tag color={sm.color}>{sm.label}</Tag>;
            },
          },
        ]}
      />
    </Card>
  );
}
