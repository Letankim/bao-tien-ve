import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Table, Tag, Typography } from 'antd';
import { AuditOutlined, ReloadOutlined } from '@ant-design/icons';
import { apiRequest } from '../api/client';
import { SectionTitle } from '../components/SectionTitle';
import type { AuditLogDto } from '../types';
import { formatVnDateTime } from '../utils/format';
import { AUDIT_ACTION_META, getMeta } from '../utils/labels';

export function AuditLogsPage() {
  const [items, setItems] = useState<AuditLogDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: AuditLogDto[]; total: number }>(
        `/api/audit-logs?page=${page}&pageSize=25`,
      );
      setItems(res.items);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card size="small">
      <SectionTitle
        icon={<AuditOutlined />}
        title="Nhật ký bảo mật & thao tác hệ thống"
        extra={
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
            Làm mới
          </Button>
        }
      />
      <Table<AuditLogDto>
        size="small"
        rowKey="id"
        loading={loading}
        scroll={{ x: 'max-content' }}
        dataSource={items}
        pagination={{ current: page, pageSize: 25, total, onChange: (p) => setPage(p) }}
        locale={{ emptyText: 'Chưa có dữ liệu nhật ký.' }}
        columns={[
          {
            title: 'Thời gian',
            dataIndex: 'created_at',
            width: 150,
            render: (v: string) => formatVnDateTime(v),
          },
          {
            title: 'Hành động',
            dataIndex: 'action',
            width: 190,
            render: (v: string) => {
              const m = getMeta(AUDIT_ACTION_META, v);
              return <Tag color={m.color}>{m.label}</Tag>;
            },
          },
          {
            title: 'Cửa hàng',
            dataIndex: 'shop_name',
            width: 180,
            render: (v: string | null, row) => v ?? row.shop_id ?? '-',
          },
          {
            title: 'Đối tượng',
            dataIndex: 'target_id',
            render: (v: string | null) => (v ? <Typography.Text code>{v}</Typography.Text> : '-'),
          },
          {
            title: 'Địa chỉ IP',
            dataIndex: 'ip',
            width: 140,
            render: (v: string | null) => v ?? '-',
          },
          {
            title: 'Thông tin bổ sung',
            dataIndex: 'metadata_json',
            render: (v: string | null) =>
              v ? <Typography.Text code style={{ fontSize: 11 }}>{v}</Typography.Text> : '-',
          },
        ]}
      />
    </Card>
  );
}
