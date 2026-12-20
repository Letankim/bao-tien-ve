import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import { HistoryOutlined, ReloadOutlined } from '@ant-design/icons';
import { apiRequest } from '../../api/client';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import type { DeliveryDto, TransactionDto } from '../../types';
import { formatVnDateTime, formatVnd, maskAccount } from '../../utils/format';
import { DELIVERY_STATUS_META, getMeta, SOURCE_META } from '../../utils/labels';
import { SectionTitle } from '../SectionTitle';

interface Props {
  shopId: string;
}

export function ShopTransactionsTab({ shopId }: Props) {
  const [items, setItems] = useState<TransactionDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [direction, setDirection] = useState<string>('');
  const [source, setSource] = useState<string>('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (direction) qs.set('direction', direction);
      if (source) qs.set('source', source);
      if (q.trim()) qs.set('q', q.trim());

      const data = await apiRequest<{
        items: TransactionDto[];
        total: number;
        page: number;
        pageSize: number;
      }>(`/api/shops/${shopId}/transactions?${qs.toString()}`);
      setItems(data.items);
      setTotal(data.total);
    } catch {
      // Ignore transient errors during background polling
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [shopId, page, pageSize, direction, source, q]);

  useEffect(() => {
    void load();
  }, [load]);

  useAutoRefresh(() => load(true), 5000, autoRefresh && page === 1);

  return (
    <Card size="small">
      <SectionTitle
        icon={<HistoryOutlined />}
        title="Lịch sử giao dịch & Trạng thái gửi Zalo"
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
          style={{ width: 260 }}
          onSearch={(val) => {
            setPage(1);
            setQ(val);
          }}
        />
        <Select
          value={direction}
          style={{ width: 150 }}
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
            { label: 'Test', value: 'test' },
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
        expandable={{
          expandedRowRender: (record) => (
            <div>
              <Typography.Text strong>Chi tiết gửi tới các nhóm Zalo:</Typography.Text>
              {(record.deliveries ?? []).length === 0 ? (
                <div style={{ color: '#6b7280', marginTop: 4 }}>Không có nhóm nào khớp bộ lọc.</div>
              ) : (
                (record.deliveries ?? []).map((d: DeliveryDto) => (
                  <div
                    key={d.id}
                    style={{
                      marginTop: 8,
                      padding: 10,
                      background: '#fafafa',
                      border: '1px solid #e5e7eb',
                      borderRadius: 6,
                    }}
                  >
                    <Space style={{ marginBottom: 4 }}>
                      {(() => {
                        const dm = getMeta(DELIVERY_STATUS_META, d.status);
                        return (
                          <Tag color={dm.color}>
                            {d.group_name ?? d.group_id}: {dm.label} (lần thử: {d.attempts})
                          </Tag>
                        );
                      })()}
                    </Space>
                    <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{d.message_text}</pre>
                  </div>
                ))
              )}
            </div>
          ),
        }}
        columns={[
          {
            title: 'Thời gian',
            dataIndex: 'occurred_at',
            width: 145,
            render: (v: string) => formatVnDateTime(v),
          },
          {
            title: 'Ngân hàng / Tài khoản',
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
          {
            title: 'Gửi Zalo',
            width: 170,
            render: (_, row) => {
              const delivs = row.deliveries ?? [];
              if (delivs.length === 0) return <Typography.Text type="secondary">Không khớp nhóm</Typography.Text>;
              return (
                <Space direction="vertical" size={2}>
                  {delivs.map((d) => {
                    const dm = getMeta(DELIVERY_STATUS_META, d.status);
                    return (
                      <Tag key={d.id} color={dm.color}>
                        {d.group_name ?? d.group_id}: {dm.label}
                      </Tag>
                    );
                  })}
                </Space>
              );
            },
          },
        ]}
      />
    </Card>
  );
}
