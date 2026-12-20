import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  ApiOutlined,
  CopyOutlined,
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SendOutlined,
  SyncOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { apiRequest } from '../../api/client';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import type { ShopDetailData, ZaloBotDto, ZaloGroupDto } from '../../types';
import { copyToClipboard } from '../../utils/format';
import { SectionTitle } from '../SectionTitle';

interface Props {
  detail: ShopDetailData;
  onRefresh: () => void;
  onSilentRefresh?: () => void | Promise<void>;
}

export function ShopBotsGroupsTab({ detail, onRefresh, onSilentRefresh }: Props) {
  const { message } = App.useApp();
  const { shop, bots, groups } = detail;

  const pendingIdsRef = useRef<Set<string>>(new Set());
  const hasPendingLink = groups.some((g) => !g.chat_id && Boolean(g.link_code));

  useEffect(() => {
    const prevPending = pendingIdsRef.current;
    const nextPending = new Set<string>();
    for (const g of groups) {
      if (!g.chat_id && g.link_code) {
        nextPending.add(g.id);
      } else if (g.chat_id && prevPending.has(g.id)) {
        message.success(`Nhóm "${g.name}" đã liên kết Zalo thành công!`);
      }
    }
    pendingIdsRef.current = nextPending;
  }, [groups, message]);

  useAutoRefresh(() => (onSilentRefresh ?? onRefresh)(), 3000, hasPendingLink);

  const [botModalOpen, setBotModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ZaloGroupDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [botForm] = Form.useForm();
  const [groupForm] = Form.useForm();

  const botNameById = new Map(bots.map((b) => [b.id, b.name]));

  const handleAddBot = async (values: { name: string; bot_token: string }) => {
    setSubmitting(true);
    try {
      const res = await apiRequest<{ webhookStatus: string }>(`/api/shops/${shop.id}/bots`, {
        method: 'POST',
        body: values,
      });
      message.success(res.webhookStatus);
      setBotModalOpen(false);
      botForm.resetFields();
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi thêm Bot');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateWebhook = async (botId: string) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/shops/${shop.id}/bots/${botId}/webhook`, {
        method: 'POST',
        body: {},
      });
      message.success(res.message);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Kích hoạt Webhook thất bại');
    }
  };

  const handleToggleBot = async (bot: ZaloBotDto, active: boolean) => {
    try {
      await apiRequest(`/api/shops/${shop.id}/bots/${bot.id}`, {
        method: 'PATCH',
        body: { is_active: active },
      });
      message.success('Đã cập nhật trạng thái Bot');
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi cập nhật Bot');
    }
  };

  const handleDeleteBot = async (botId: string) => {
    try {
      await apiRequest(`/api/shops/${shop.id}/bots/${botId}`, { method: 'DELETE' });
      message.success('Đã xóa Bot');
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi xóa Bot');
    }
  };

  const openCreateGroup = () => {
    setEditingGroup(null);
    groupForm.resetFields();
    groupForm.setFieldsValue({
      bot_id: bots[0]?.id,
      notify_in: true,
      notify_out: false,
      show_balance: false,
    });
    setGroupModalOpen(true);
  };

  const openEditGroup = (g: ZaloGroupDto) => {
    setEditingGroup(g);
    groupForm.setFieldsValue({
      bot_id: g.bot_id,
      name: g.name,
      chat_id: g.chat_id ?? '',
      notify_in: g.notify_in === 1,
      notify_out: g.notify_out === 1,
      show_balance: g.show_balance === 1,
      account_filter: g.account_filter ?? '',
      va_filter: g.va_filter ?? '',
    });
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (values: {
    bot_id: string;
    name: string;
    chat_id?: string;
    notify_in: boolean;
    notify_out: boolean;
    show_balance: boolean;
    account_filter?: string;
    va_filter?: string;
  }) => {
    setSubmitting(true);
    try {
      if (editingGroup) {
        await apiRequest(`/api/shops/${shop.id}/groups/${editingGroup.id}`, {
          method: 'PATCH',
          body: {
            name: values.name,
            chat_id: values.chat_id?.trim() ? values.chat_id.trim() : undefined,
            notify_in: values.notify_in,
            notify_out: values.notify_out,
            show_balance: values.show_balance,
            account_filter: values.account_filter || null,
            va_filter: values.va_filter || null,
          },
        });
        message.success('Đã cập nhật quy tắc nhóm Zalo');
      } else {
        const created = await apiRequest<ZaloGroupDto>(`/api/shops/${shop.id}/groups`, {
          method: 'POST',
          body: values,
        });
        if (created.link_code) {
          message.success(`Đã tạo nhóm! Nhắn @bot ${created.link_code} trong nhóm Zalo để liên kết.`);
        } else {
          message.success('Đã thêm nhóm Zalo');
        }
      }
      setGroupModalOpen(false);
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lưu nhóm thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRelinkGroup = async (groupId: string) => {
    try {
      const res = await apiRequest<{ link_code: string }>(
        `/api/shops/${shop.id}/groups/${groupId}/relink`,
        { method: 'POST', body: {} },
      );
      message.success(`Mã liên kết mới: ${res.link_code} (hiệu lực 30 phút)`);
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tạo lại mã');
    }
  };

  const handleTestGroup = async (groupId: string) => {
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/shops/${shop.id}/groups/${groupId}/test`,
        { method: 'POST', body: {} },
      );
      message.success(res.message);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Gửi thử thất bại');
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    try {
      await apiRequest(`/api/shops/${shop.id}/groups/${groupId}`, { method: 'DELETE' });
      message.success('Đã xóa nhóm Zalo');
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi xóa nhóm');
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <SectionTitle
          icon={<RobotOutlined />}
          title="1. Danh sách Zalo Bot (BYOB — Token mã hóa AES-256-GCM)"
          extra={
            <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setBotModalOpen(true)}>
              Thêm Bot Zalo
            </Button>
          }
        />
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Mỗi cửa hàng tạo bot riêng tại bot.zaloplatforms.com (Gói Basic 0đ: tối đa 3.000 tin/tháng, 3 nhóm/bot). Hệ thống không bao giờ trả Bot Token thô về trình duyệt."
        />
        <Table<ZaloBotDto>
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ x: 'max-content' }}
          dataSource={bots}
          locale={{ emptyText: 'Chưa có Bot Zalo nào. Nhấn "Thêm Bot Zalo" để bắt đầu.' }}
          columns={[
            {
              title: 'Tên Bot',
              dataIndex: 'name',
              render: (v: string, row) => (
                <div>
                  <Typography.Text strong>{v}</Typography.Text>
                  <div style={{ fontSize: 12, color: '#6b7280' }}>{row.id}</div>
                </div>
              ),
            },
            {
              title: 'Webhook URL',
              dataIndex: 'webhook_url',
              render: (url: string) => (
                <Space>
                  <Typography.Text code style={{ fontSize: 12 }}>
                    {url}
                  </Typography.Text>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => void copyToClipboard(url).then((ok) => ok && message.success('Đã sao chép URL'))}
                  />
                </Space>
              ),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'is_active',
              width: 110,
              render: (v: number, row) => (
                <Switch
                  size="small"
                  checked={v === 1}
                  onChange={(checked) => void handleToggleBot(row, checked)}
                />
              ),
            },
            {
              title: 'Thao tác',
              width: 220,
              render: (_, row) => (
                <Space>
                  <Button size="small" icon={<ApiOutlined />} onClick={() => void handleActivateWebhook(row.id)}>
                    Kích hoạt Webhook
                  </Button>
                  <Popconfirm
                    title="Xóa Bot này?"
                    description="Các nhóm thuộc Bot này cũng sẽ bị xóa."
                    onConfirm={() => void handleDeleteBot(row.id)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Card size="small">
        <SectionTitle
          icon={<TeamOutlined />}
          title="2. Nhóm Zalo nhận thông báo & Quy tắc phân luồng"
          extra={
            <Space size={8} wrap>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => onRefresh()}>
                Làm mới
              </Button>
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                disabled={bots.length === 0}
                onClick={openCreateGroup}
              >
                Thêm nhóm Zalo
              </Button>
            </Space>
          }
        />
        <Table<ZaloGroupDto>
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ x: 'max-content' }}
          dataSource={groups}
          locale={{ emptyText: 'Chưa có nhóm nhận tin nào.' }}
          columns={[
            {
              title: 'Nhóm / Bot',
              dataIndex: 'name',
              render: (v: string, row) => (
                <div>
                  <Typography.Text strong>{v}</Typography.Text>
                  <div style={{ fontSize: 12, color: '#6b7280' }}>
                    Bot: {botNameById.get(row.bot_id) ?? row.bot_id}
                  </div>
                </div>
              ),
            },
            {
              title: 'Trạng thái liên kết',
              render: (_, row) =>
                row.chat_id ? (
                  <div>
                    <Tag color="success">Đã liên kết</Tag>
                    <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                      Chat ID: <Typography.Text code>{row.chat_id}</Typography.Text>
                    </div>
                  </div>
                ) : (
                  <div>
                    <Tag color="warning">Chờ liên kết</Tag>
                    <div style={{ fontSize: 12, marginTop: 4, lineHeight: 1.5 }}>
                      Tag <Typography.Text strong>@{botNameById.get(row.bot_id) ?? 'TênBot'}</Typography.Text> (chọn chữ xanh) + mã{' '}
                      <Typography.Text code>{row.link_code ?? '------'}</Typography.Text>
                      {row.link_code ? (
                        <Button
                          size="small"
                          type="text"
                          icon={<CopyOutlined />}
                          onClick={() =>
                            void copyToClipboard(row.link_code ?? '').then(
                              (ok) => ok && message.success('Đã sao chép mã 6 số'),
                            )
                          }
                        />
                      ) : null}
                    </div>
                    <div style={{ marginTop: 2 }}>
                      <Badge
                        status="processing"
                        text={
                          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                            Tự cập nhật realtime (3 giây)
                          </Typography.Text>
                        }
                      />
                    </div>
                  </div>
                ),
            },
            {
              title: 'Quy tắc hiển thị & Lọc',
              render: (_, row) => (
                <Space wrap size={[4, 4]}>
                  {row.notify_in === 1 ? <Tag color="green">Tiền vào (+)</Tag> : null}
                  {row.notify_out === 1 ? <Tag color="red">Tiền ra (-)</Tag> : null}
                  <Tag color={row.show_balance === 1 ? 'orange' : 'default'}>
                    {row.show_balance === 1 ? 'Hiện số dư' : 'Ẩn số dư'}
                  </Tag>
                  {row.account_filter ? <Tag color="blue">TK: {row.account_filter}</Tag> : null}
                  {row.va_filter ? <Tag color="purple">VA: {row.va_filter}</Tag> : null}
                </Space>
              ),
            },
            {
              title: 'Thao tác',
              width: 240,
              render: (_, row) => (
                <Space wrap>
                  {row.chat_id ? (
                    <Button size="small" type="primary" icon={<SendOutlined />} onClick={() => void handleTestGroup(row.id)}>
                      Gửi thử
                    </Button>
                  ) : null}
                  <Button size="small" onClick={() => openEditGroup(row)}>
                    Sửa
                  </Button>
                  <Button size="small" icon={<SyncOutlined />} onClick={() => void handleRelinkGroup(row.id)}>
                    Mã mới
                  </Button>
                  <Popconfirm title="Xóa nhóm này?" onConfirm={() => void handleDeleteGroup(row.id)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      {/* Add Bot Modal */}
      <Modal
        title="Thêm Zalo Bot (BYOB)"
        open={botModalOpen}
        onCancel={() => setBotModalOpen(false)}
        onOk={() => botForm.submit()}
        confirmLoading={submitting}
        okText="Lưu Bot"
      >
        <Form form={botForm} layout="vertical" onFinish={(v) => void handleAddBot(v)}>
          <Form.Item name="name" label="Tên gợi nhớ Bot" rules={[{ required: true, message: 'Nhập tên Bot' }]}>
            <Input placeholder="VD: Bot cửa hàng hoa" />
          </Form.Item>
          <Form.Item
            name="bot_token"
            label="Bot Token (từ Zalo Bot Creator)"
            rules={[{ required: true, message: 'Dán Bot Token' }, { min: 8, message: 'Token quá ngắn' }]}
          >
            <Input.Password placeholder="Dán Bot Token..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* Add/Edit Group Modal */}
      <Modal
        title={editingGroup ? 'Chỉnh sửa nhóm Zalo' : 'Thêm nhóm Zalo nhận thông báo'}
        open={groupModalOpen}
        onCancel={() => setGroupModalOpen(false)}
        onOk={() => groupForm.submit()}
        confirmLoading={submitting}
        okText="Lưu nhóm"
      >
        <Form form={groupForm} layout="vertical" onFinish={(v) => void handleSaveGroup(v)}>
          {!editingGroup ? (
            <Form.Item name="bot_id" label="Chọn Bot Zalo" rules={[{ required: true }]}>
              <Select options={bots.map((b) => ({ label: b.name, value: b.id }))} />
            </Form.Item>
          ) : null}
          <Form.Item name="name" label="Tên nhóm hiển thị" rules={[{ required: true, message: 'Nhập tên nhóm' }]}>
            <Input placeholder="VD: Cửa hàng hoa - Thu ngân" />
          </Form.Item>
          <Form.Item
            name="chat_id"
            label="Chat ID / ID trò chuyện (tùy chọn — để trống để tự liên kết qua mã 6 số)"
          >
            <Input placeholder="VD: zgr-... hoặc ID lấy từ tin nhắn /id" />
          </Form.Item>
          <Form.Item name="account_filter" label="Lọc theo 4 số cuối / số TK (tùy chọn)">
            <Input placeholder="VD: 6548 (để trống = tất cả tài khoản)" />
          </Form.Item>
          <Form.Item name="va_filter" label="Lọc theo mã VA hoặc Nhãn VA (tùy chọn)">
            <Input placeholder="VD: VA Quầy 1" />
          </Form.Item>
          <Form.Item name="notify_in" valuePropName="checked" style={{ marginBottom: 6 }}>
            <Checkbox>Báo tiền vào (+)</Checkbox>
          </Form.Item>
          <Form.Item name="notify_out" valuePropName="checked" style={{ marginBottom: 6 }}>
            <Checkbox>Báo tiền ra (-)</Checkbox>
          </Form.Item>
          <Form.Item name="show_balance" valuePropName="checked" style={{ marginBottom: 0 }}>
            <Checkbox>Hiển thị số dư (khuyên tắt cho nhóm thu ngân để bảo mật)</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
