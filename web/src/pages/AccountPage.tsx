import React, { useState } from 'react';
import { App, Button, Card, Col, Descriptions, Form, Input, Popconfirm, Row, Space, Tag } from 'antd';
import { LockOutlined, LogoutOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { evaluatePassword, PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { SectionTitle } from '../components/SectionTitle';
import { useAuth } from '../context/AuthContext';
import type { PublicUser } from '../types';
import { formatVnDateTime } from '../utils/format';
import { getMeta, PLAN_META } from '../utils/labels';

export function AccountPage() {
  const { user, setUser } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPass, setSavingPass] = useState(false);
  const [passForm] = Form.useForm();
  const watchedNewPass = Form.useWatch('newPassword', passForm) ?? '';

  if (!user) return null;

  const planMeta = getMeta(PLAN_META, user.plan);

  const handleUpdateProfile = async (values: { name: string; business_name?: string; phone?: string }) => {
    setSavingProfile(true);
    try {
      const updated = await apiRequest<PublicUser>('/api/auth/profile', {
        method: 'PATCH',
        body: values,
      });
      setUser(updated);
      message.success('Đã cập nhật thông tin tài khoản');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Cập nhật thất bại');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (values: {
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }) => {
    setSavingPass(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: values,
      });
      message.success('Đổi mật khẩu thành công. Các phiên đăng nhập khác đã được thu hồi.');
      passForm.resetFields();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại');
    } finally {
      setSavingPass(false);
    }
  };

  const handleLogoutAll = async () => {
    try {
      await apiRequest('/api/auth/logout-all', { method: 'POST', body: {} });
      setUser(null);
      message.success('Đã đăng xuất khỏi tất cả thiết bị');
      navigate('/login');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Thao tác thất bại');
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <SectionTitle icon={<UserOutlined />} title="Thông tin tài khoản & Gói dịch vụ" />
        <Descriptions bordered size="small" column={{ xs: 1, md: 2 }} style={{ marginBottom: 18 }}>
          <Descriptions.Item label="Email">{user.email}</Descriptions.Item>
          <Descriptions.Item label="Gói dịch vụ">
            <Tag color={planMeta.color}>{planMeta.label}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Họ và tên">{user.name || '-'}</Descriptions.Item>
          <Descriptions.Item label="Số điện thoại">{user.phone || '-'}</Descriptions.Item>
          <Descriptions.Item label="Cửa hàng / Doanh nghiệp">{user.business_name || '-'}</Descriptions.Item>
          <Descriptions.Item label="Ngày đăng ký">{formatVnDateTime(user.created_at)}</Descriptions.Item>
        </Descriptions>

        <Form
          layout="vertical"
          initialValues={{
            name: user.name,
            business_name: user.business_name,
            phone: user.phone,
          }}
          onFinish={(v) => void handleUpdateProfile(v)}
        >
          <Row gutter={12}>
            <Col xs={24} md={8}>
              <Form.Item
                name="name"
                label="Họ và tên"
                rules={[
                  { required: true, message: 'Nhập họ và tên' },
                  { min: 2, message: 'Tối thiểu 2 ký tự' },
                ]}
              >
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="business_name"
                label="Tên cửa hàng / Doanh nghiệp"
                rules={[{ min: 2, message: 'Tối thiểu 2 ký tự' }]}
              >
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="phone" label="Số điện thoại">
                <Input placeholder="0912345678" />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" loading={savingProfile}>
            Lưu thông tin hồ sơ
          </Button>
        </Form>
      </Card>

      <Card size="small">
        <SectionTitle icon={<LockOutlined />} title="Bảo mật mật khẩu & Phiên đăng nhập" />
        <Form
          form={passForm}
          layout="vertical"
          style={{ maxWidth: 460 }}
          onFinish={(v) => void handleChangePassword(v)}
        >
          <Form.Item
            name="currentPassword"
            label="Mật khẩu hiện tại"
            rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="Mật khẩu mới"
            rules={[
              { required: true, message: 'Nhập mật khẩu mới' },
              {
                validator: (_, value: string) => {
                  if (!value) return Promise.resolve();
                  const ev = evaluatePassword(value, user.email);
                  if (!ev.isValid) {
                    return Promise.reject(new Error('Mật khẩu chưa đạt đủ tiêu chuẩn bảo mật bên dưới'));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <PasswordStrengthMeter password={watchedNewPass} email={user.email} />
          <Form.Item
            name="confirmNewPassword"
            label="Xác nhận mật khẩu mới"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'Nhập lại mật khẩu mới' },
              ({ getFieldValue }) => ({
                validator(_, value: string) {
                  if (!value || getFieldValue('newPassword') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error('Mật khẩu xác nhận không khớp'));
                },
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Space wrap>
            <Button type="primary" htmlType="submit" loading={savingPass}>
              Cập nhật mật khẩu
            </Button>
            <Popconfirm
              title="Đăng xuất khỏi mọi thiết bị?"
              description="Tất cả phiên đang mở (kể cả thiết bị hiện tại) sẽ bị thu hồi."
              onConfirm={() => void handleLogoutAll()}
            >
              <Button danger icon={<LogoutOutlined />}>
                Đăng xuất tất cả thiết bị
              </Button>
            </Popconfirm>
          </Space>
        </Form>
      </Card>
    </Space>
  );
}
