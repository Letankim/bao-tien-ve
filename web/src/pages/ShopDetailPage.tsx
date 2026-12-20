import React, { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Form, Input, Modal, Popconfirm, Skeleton, Space, Switch, Tabs, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { RevenueAnalyticsPanel } from '../components/analytics/RevenueAnalyticsPanel';
import { ShopBotsGroupsTab } from '../components/shop/ShopBotsGroupsTab';
import { ShopOverviewTab } from '../components/shop/ShopOverviewTab';
import { ShopTestLogsTab } from '../components/shop/ShopTestLogsTab';
import { ShopTransactionsTab } from '../components/shop/ShopTransactionsTab';
import { ShopVaTab } from '../components/shop/ShopVaTab';
import type { ShopDetailData } from '../types';

export function ShopDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [detail, setDetail] = useState<ShopDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) {
      setLoading(true);
    }
    try {
      const data = await apiRequest<ShopDetailData>(`/api/shops/${id}`);
      setDetail(data);
    } catch (err) {
      if (!silent) {
        message.error(err instanceof Error ? err.message : 'Không tải được cửa hàng');
        navigate('/shops');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [id, message, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = () => {
    if (!detail) return;
    form.setFieldsValue({
      name: detail.shop.name,
      description: detail.shop.description,
      is_active: detail.shop.is_active === 1,
    });
    setEditOpen(true);
  };

  const handleUpdate = async (values: { name: string; description?: string; is_active: boolean }) => {
    if (!detail) return;
    setSaving(true);
    try {
      await apiRequest(`/api/shops/${detail.shop.id}`, {
        method: 'PATCH',
        body: values,
      });
      message.success('Đã cập nhật thông tin cửa hàng');
      setEditOpen(false);
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Cập nhật thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShop = async () => {
    if (!detail) return;
    try {
      await apiRequest(`/api/shops/${detail.shop.id}`, { method: 'DELETE' });
      message.success('Đã xóa cửa hàng');
      navigate('/shops');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Xóa thất bại');
    }
  };

  if (loading && !detail) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (!detail) return null;

  return (
    <div>
      {/* Action Header Strip matching Online.gov.vn reference */}
      <div className="action-strip">
        <Space size={24} wrap>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/shops')}>
            Quay lại danh sách
          </Button>
          <div>
            <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>TRẠNG THÁI</div>
            <Tag color={detail.shop.is_active === 1 ? 'success' : 'default'} style={{ marginTop: 2 }}>
              {detail.shop.is_active === 1 ? 'Hoạt động' : 'Tạm ngưng'}
            </Tag>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>CỬA HÀNG</div>
            <Typography.Text strong>{detail.shop.name}</Typography.Text>
          </div>
        </Space>

        <Space wrap>
          <Button
            type="primary"
            style={{ background: '#1d4ed8', borderColor: '#1d4ed8' }}
            icon={<EditOutlined />}
            onClick={openEdit}
          >
            Chỉnh sửa thông tin
          </Button>
          <Popconfirm
            title="Xóa cửa hàng này?"
            description="Toàn bộ bot, nhóm, lịch sử giao dịch sẽ bị xóa vĩnh viễn."
            okText="Xóa"
            cancelText="Hủy"
            onConfirm={() => void handleDeleteShop()}
          >
            <Button type="primary" danger icon={<DeleteOutlined />}>
              Xóa cửa hàng
            </Button>
          </Popconfirm>
        </Space>
      </div>

      {/* Tabbed Workspace */}
      <Card size="small">
        <Tabs
          defaultActiveKey="overview"
          items={[
            {
              key: 'overview',
              label: 'Thông tin & Kết nối',
              children: <ShopOverviewTab detail={detail} onRefresh={() => void load()} />,
            },
            {
              key: 'bots',
              label: `Bot & Nhóm Zalo (${detail.bots.length}/${detail.groups.length})`,
              children: (
                <ShopBotsGroupsTab
                  detail={detail}
                  onRefresh={() => void load()}
                  onSilentRefresh={() => load(true)}
                />
              ),
            },
            {
              key: 'va',
              label: `Tài khoản định danh (VA) (${detail.vaAliases.length})`,
              children: <ShopVaTab detail={detail} onRefresh={() => void load()} />,
            },
            {
              key: 'transactions',
              label: 'Lịch sử giao dịch',
              children: <ShopTransactionsTab shopId={detail.shop.id} />,
            },
            {
              key: 'analytics',
              label: 'Thống kê doanh thu',
              children: <RevenueAnalyticsPanel lockedShopId={detail.shop.id} />,
            },
            {
              key: 'test',
              label: 'Kiểm thử & Nhật ký',
              children: <ShopTestLogsTab shopId={detail.shop.id} />,
            },
          ]}
        />
      </Card>

      <Modal
        title="Chỉnh sửa thông tin cửa hàng"
        open={editOpen}
        onCancel={() => setEditOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saving}
        okText="Lưu thay đổi"
      >
        <Form form={form} layout="vertical" onFinish={(v) => void handleUpdate(v)}>
          <Form.Item name="name" label="Tên cửa hàng" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Mô tả / Ghi chú">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="is_active" label="Cho phép tiếp nhận giao dịch" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
