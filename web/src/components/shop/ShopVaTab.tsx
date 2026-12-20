import React, { useState } from 'react';
import { App, Button, Card, Col, Form, Input, Popconfirm, Row, Table, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined, TagOutlined } from '@ant-design/icons';
import { apiRequest } from '../../api/client';
import type { ShopDetailData, VaAliasDto } from '../../types';
import { SectionTitle } from '../SectionTitle';

interface Props {
  detail: ShopDetailData;
  onRefresh: () => void;
}

export function ShopVaTab({ detail, onRefresh }: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleSave = async (values: { va_code: string; label: string }) => {
    setSaving(true);
    try {
      await apiRequest(`/api/shops/${detail.shop.id}/va`, {
        method: 'POST',
        body: values,
      });
      message.success(`Đã lưu nhãn ${values.va_code} → ${values.label}`);
      form.resetFields();
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lưu nhãn VA thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (vaId: string) => {
    try {
      await apiRequest(`/api/shops/${detail.shop.id}/va/${vaId}`, { method: 'DELETE' });
      message.success('Đã xóa nhãn VA');
      onRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Xóa thất bại');
    }
  };

  return (
    <Card size="small">
      <SectionTitle
        icon={<TagOutlined />}
        title="Nhãn tài khoản định danh / Quầy thu ngân (VA)"
      />
      <Typography.Paragraph type="secondary" style={{ marginBottom: 14 }}>
        Ánh xạ mã VA từ ngân hàng hoặc SePay/Casso (VD: <Typography.Text code>VA001</Typography.Text>) sang tên quầy như{' '}
        <Typography.Text strong>VA Quầy 1</Typography.Text> để tin nhắn Zalo hiển thị{' '}
        <Typography.Text code>Vietcombank ••••6548 · VA Quầy 1</Typography.Text>.
      </Typography.Paragraph>

      <Form form={form} onFinish={(v) => void handleSave(v)} style={{ marginBottom: 16 }}>
        <Row gutter={[10, 10]}>
          <Col xs={24} sm={8}>
            <Form.Item
              name="va_code"
              rules={[{ required: true, message: 'Nhập mã VA' }]}
              style={{ marginBottom: 0 }}
            >
              <Input placeholder="Mã VA (VD: VA001)" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={10}>
            <Form.Item
              name="label"
              rules={[{ required: true, message: 'Nhập nhãn hiển thị' }]}
              style={{ marginBottom: 0 }}
            >
              <Input placeholder="Tên gợi nhớ (VD: VA Quầy 1)" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={6}>
            <Button type="primary" htmlType="submit" icon={<PlusOutlined />} loading={saving} block>
              Lưu nhãn VA
            </Button>
          </Col>
        </Row>
      </Form>

      <Table<VaAliasDto>
        size="small"
        rowKey="id"
        pagination={false}
        scroll={{ x: 'max-content' }}
        dataSource={detail.vaAliases}
        locale={{ emptyText: 'Chưa có nhãn VA nào.' }}
        columns={[
          {
            title: 'Mã VA',
            dataIndex: 'va_code',
            width: 220,
            render: (v: string) => <Typography.Text code>{v}</Typography.Text>,
          },
          { title: 'Nhãn hiển thị trên Zalo', dataIndex: 'label' },
          {
            title: 'Thao tác',
            width: 100,
            render: (_, row) => (
              <Popconfirm title="Xóa nhãn VA này?" onConfirm={() => void handleDelete(row.id)}>
                <Button size="small" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            ),
          },
        ]}
      />
    </Card>
  );
}
