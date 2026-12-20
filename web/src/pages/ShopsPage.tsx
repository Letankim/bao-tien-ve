import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { DeleteOutlined, EyeOutlined, PlusOutlined, ShopOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { SectionTitle } from '../components/SectionTitle';
import type { MaskedShop } from '../types';
import { formatVnDateTime, formatVnd } from '../utils/format';

export function ShopsPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [shops, setShops] = useState<MaskedShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<MaskedShop[]>('/api/shops');
      setShops(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter(
      (s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  }, [shops, search]);

  const handleCreate = async (values: { name: string; description?: string }) => {
    setCreating(true);
    try {
      const res = await apiRequest<{ shop: MaskedShop }>('/api/shops', {
        method: 'POST',
        body: values,
      });
      message.success('Đã tạo cửa hàng mới');
      setModalOpen(false);
      form.resetFields();
      navigate(`/shops/${res.shop.id}`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Tạo cửa hàng thất bại');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/shops/${id}`, { method: 'DELETE' });
      message.success('Đã xóa cửa hàng');
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Xóa thất bại');
    }
  };

  return (
    <Card size="small">
      <SectionTitle
        icon={<ShopOutlined />}
        title={`Quản lý cửa hàng (${filtered.length})`}
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="Tìm tên hoặc mã cửa hàng..."
              style={{ width: 240, maxWidth: '100%' }}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
              Tạo cửa hàng mới
            </Button>
          </Space>
        }
      />

      <Table<MaskedShop>
        size="small"
        rowKey="id"
        loading={loading}
        scroll={{ x: 'max-content' }}
        dataSource={filtered}
        pagination={{ pageSize: 15 }}
        locale={{ emptyText: 'Bạn chưa có cửa hàng nào. Nhấn "Tạo cửa hàng mới" để bắt đầu.' }}
        columns={[
          {
            title: 'Cửa hàng',
            dataIndex: 'name',
            render: (name: string, row) => (
              <div>
                <a style={{ fontWeight: 600 }} onClick={() => navigate(`/shops/${row.id}`)}>
                  {name}
                </a>
                <div style={{ fontSize: 12, color: '#6b7280' }}>{row.id}</div>
              </div>
            ),
          },
          {
            title: 'Trạng thái hoạt động',
            dataIndex: 'is_active',
            width: 150,
            render: (v: number) => (
              <Tag color={v === 1 ? 'success' : 'default'}>
                {v === 1 ? 'Hoạt động' : 'Tạm ngưng'}
              </Tag>
            ),
          },
          {
            title: 'Bot / Nhóm',
            width: 130,
            render: (_, row) => `${row.bot_count ?? 0} bot · ${row.group_count ?? 0} nhóm`,
          },
          {
            title: 'Tiền vào hôm nay',
            width: 180,
            render: (_, row) => (
              <div>
                <Typography.Text strong style={{ color: '#16a34a' }}>
                  +{formatVnd(row.today_in_amount ?? 0)} đ
                </Typography.Text>
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  {row.today_in_count ?? 0} giao dịch
                </div>
              </div>
            ),
          },
          {
            title: 'Ngày tạo',
            dataIndex: 'created_at',
            width: 145,
            render: (v: string) => formatVnDateTime(v),
          },
          {
            title: 'Thao tác',
            width: 170,
            render: (_, row) => (
              <Space>
                <Button size="small" type="primary" icon={<EyeOutlined />} onClick={() => navigate(`/shops/${row.id}`)}>
                  Quản lý
                </Button>
                <Popconfirm
                  title="Xóa cửa hàng này?"
                  description="Toàn bộ bot, nhóm, lịch sử giao dịch của cửa hàng sẽ bị xóa."
                  onConfirm={() => void handleDelete(row.id)}
                >
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="Tạo cửa hàng mới"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={creating}
        okText="Tạo cửa hàng"
      >
        <Form form={form} layout="vertical" onFinish={(v) => void handleCreate(v)}>
          <Form.Item
            name="name"
            label="Tên cửa hàng"
            rules={[{ required: true, message: 'Vui lòng nhập tên cửa hàng' }]}
          >
            <Input placeholder="VD: Cửa hàng hoa - Chi nhánh 1" />
          </Form.Item>
          <Form.Item name="description" label="Mô tả / Ghi chú">
            <Input.TextArea rows={3} placeholder="VD: Nhận thông báo chuyển khoản quầy thu ngân" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
