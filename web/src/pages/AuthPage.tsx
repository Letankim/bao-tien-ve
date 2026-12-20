import React, { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Col,
  Form,
  Grid,
  Input,
  Modal,
  Row,
  Space,
  Tabs,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  LockOutlined,
  MailOutlined,
  PhoneOutlined,
  ShopOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Navigate, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';
import { evaluatePassword, PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { useAuth } from '../context/AuthContext';
import type { PublicUser } from '../types';

export function AuthPage({ defaultMode = 'login' }: { defaultMode?: 'login' | 'register' }) {
  const { user, setUser } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.md !== false;

  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [loading, setLoading] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [registerForm] = Form.useForm();
  const watchedPassword = Form.useWatch('password', registerForm) ?? '';
  const watchedEmail = Form.useWatch('email', registerForm) ?? '';

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleLogin = async (values: { email: string; password: string }) => {
    setLoading(true);
    try {
      const u = await apiRequest<PublicUser>('/api/auth/login', {
        method: 'POST',
        body: values,
      });
      setUser(u);
      message.success('Đăng nhập thành công');
      navigate('/');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (values: {
    name: string;
    businessName: string;
    phone: string;
    email: string;
    password: string;
    confirmPassword: string;
    acceptTerms: boolean;
  }) => {
    setLoading(true);
    try {
      const u = await apiRequest<PublicUser>('/api/auth/register', {
        method: 'POST',
        body: values,
      });
      setUser(u);
      message.success('Đăng ký tài khoản trải nghiệm thành công');
      navigate('/');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đăng ký thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isDesktop ? 24 : 12,
        background: '#f4f5f7',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 940,
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          overflow: 'hidden',
        }}
      >
        <Row>
          {/* Left institutional brand panel */}
          <Col
            xs={24}
            md={10}
            style={{
              background: '#fafafa',
              borderRight: isDesktop ? '1px solid #e5e7eb' : 'none',
              borderBottom: !isDesktop ? '1px solid #e5e7eb' : 'none',
              padding: isDesktop ? '36px 32px' : '24px 20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 24,
            }}
          >
            <div>
              <BrandLogo size="lg" />
              <Typography.Title
                level={4}
                style={{ marginTop: 28, marginBottom: 10, color: '#111827', lineHeight: 1.4 }}
              >
                Nền tảng thông báo biến động giao dịch cho doanh nghiệp
              </Typography.Title>
              <Typography.Paragraph type="secondary" style={{ fontSize: 13.5, marginBottom: 20 }}>
                Chuẩn hóa quy trình xác nhận thanh toán tại quầy thu ngân qua Zalo Bot với khả năng phân quyền nhóm và bảo mật dữ liệu theo tiêu chuẩn doanh nghiệp.
              </Typography.Paragraph>

              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                {[
                  'Hỗ trợ iOS 27 Shortcuts, Android (MacroDroid), SePay & Casso v2',
                  'Tự động ẩn số dư đối với nhóm thu ngân, khử trùng lặp giao dịch',
                  'Mã hóa AES-256-GCM cho khóa Bot Zalo & ghi nhận đầy đủ nhật ký bảo mật',
                ].map((text) => (
                  <div
                    key={text}
                    style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: '#374151' }}
                  >
                    <CheckCircleOutlined style={{ color: '#b91c1c', marginTop: 3, flexShrink: 0 }} />
                    <span>{text}</span>
                  </div>
                ))}
              </Space>
            </div>

            <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 14 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Sản phẩm thuộc hệ sinh thái công nghệ <strong style={{ color: '#111827' }}>3DO TECH</strong>
              </Typography.Text>
            </div>
          </Col>

          {/* Right auth form panel */}
          <Col xs={24} md={14} style={{ padding: isDesktop ? '28px 36px' : '20px 18px' }}>
            <Tabs
              activeKey={mode}
              onChange={(k) => {
                const next = k as 'login' | 'register';
                setMode(next);
                navigate(next === 'login' ? '/login' : '/register', { replace: true });
              }}
              items={[
                {
                  key: 'login',
                  label: 'Đăng nhập',
                  children: (
                    <Form layout="vertical" onFinish={(v) => void handleLogin(v)} style={{ marginTop: 8 }}>
                      <Form.Item
                        name="email"
                        label="Email đăng nhập"
                        rules={[
                          { required: true, message: 'Vui lòng nhập email' },
                          { type: 'email', message: 'Email không đúng định dạng' },
                        ]}
                      >
                        <Input
                          size="large"
                          prefix={<MailOutlined style={{ color: '#9ca3af' }} />}
                          placeholder="name@company.vn"
                          autoComplete="email"
                        />
                      </Form.Item>
                      <Form.Item
                        name="password"
                        label="Mật khẩu"
                        rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
                      >
                        <Input.Password
                          size="large"
                          prefix={<LockOutlined style={{ color: '#9ca3af' }} />}
                          placeholder="Nhập mật khẩu"
                          autoComplete="current-password"
                        />
                      </Form.Item>
                      <Button
                        type="primary"
                        htmlType="submit"
                        block
                        loading={loading}
                        size="large"
                        style={{ marginTop: 8 }}
                      >
                        Đăng nhập hệ thống
                      </Button>
                      <div style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: '#6b7280' }}>
                        Chưa có tài khoản?{' '}
                        <a
                          onClick={() => {
                            setMode('register');
                            navigate('/register', { replace: true });
                          }}
                        >
                          Đăng ký trải nghiệm miễn phí
                        </a>
                      </div>
                    </Form>
                  ),
                },
                {
                  key: 'register',
                  label: 'Đăng ký trải nghiệm',
                  children: (
                    <div style={{ marginTop: 4 }}>
                      <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 14 }}
                        message="Đăng ký trải nghiệm miễn phí"
                        description="Đầy đủ tính năng kết nối iOS, Android, SePay, Casso và Bot Zalo. Không yêu cầu thẻ thanh toán."
                      />
                      <Form
                        form={registerForm}
                        layout="vertical"
                        onFinish={(v) => void handleRegister(v)}
                        scrollToFirstError
                      >
                        <Row gutter={12}>
                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="name"
                              label="Họ và tên"
                              rules={[
                                { required: true, message: 'Vui lòng nhập họ và tên' },
                                { min: 2, message: 'Tối thiểu 2 ký tự' },
                              ]}
                            >
                              <Input
                                prefix={<UserOutlined style={{ color: '#9ca3af' }} />}
                                placeholder="Nguyễn Văn A"
                                autoComplete="name"
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="phone"
                              label="Số điện thoại"
                              rules={[
                                { required: true, message: 'Vui lòng nhập số điện thoại' },
                                {
                                  validator: (_, val: string) => {
                                    if (!val) return Promise.resolve();
                                    const cleaned = val.replace(/[\s.\-()]/g, '');
                                    const norm = cleaned.startsWith('+84')
                                      ? `0${cleaned.slice(3)}`
                                      : cleaned.startsWith('84') && cleaned.length === 11
                                        ? `0${cleaned.slice(2)}`
                                        : cleaned;
                                    if (/^0(3|5|7|8|9)\d{8}$/.test(norm)) {
                                      return Promise.resolve();
                                    }
                                    return Promise.reject(new Error('Số điện thoại VN không hợp lệ'));
                                  },
                                },
                              ]}
                            >
                              <Input
                                prefix={<PhoneOutlined style={{ color: '#9ca3af' }} />}
                                placeholder="0912345678"
                                autoComplete="tel"
                              />
                            </Form.Item>
                          </Col>
                        </Row>

                        <Form.Item
                          name="businessName"
                          label="Tên cửa hàng / Doanh nghiệp"
                          rules={[
                            { required: true, message: 'Vui lòng nhập tên cửa hàng hoặc doanh nghiệp' },
                            { min: 2, message: 'Tối thiểu 2 ký tự' },
                          ]}
                        >
                          <Input
                            prefix={<ShopOutlined style={{ color: '#9ca3af' }} />}
                            placeholder="VD: Công ty TNHH Hoa Tươi ABC"
                            autoComplete="organization"
                          />
                        </Form.Item>

                        <Form.Item
                          name="email"
                          label="Email công việc"
                          rules={[
                            { required: true, message: 'Vui lòng nhập email' },
                            { type: 'email', message: 'Email không đúng định dạng' },
                          ]}
                        >
                          <Input
                            prefix={<MailOutlined style={{ color: '#9ca3af' }} />}
                            placeholder="admin@company.vn"
                            autoComplete="email"
                          />
                        </Form.Item>

                        <Form.Item
                          name="password"
                          label="Mật khẩu"
                          dependencies={['email']}
                          rules={[
                            { required: true, message: 'Vui lòng nhập mật khẩu' },
                            {
                              validator: (_, value: string) => {
                                if (!value) return Promise.resolve();
                                const ev = evaluatePassword(value, watchedEmail);
                                if (!ev.checks.noEdgeSpace) {
                                  return Promise.reject(new Error('Không để khoảng trắng đầu hoặc cuối'));
                                }
                                if (!ev.checks.notCommon) {
                                  return Promise.reject(new Error('Mật khẩu quá phổ biến, vui lòng chọn mật khẩu khác'));
                                }
                                if (!ev.checks.notEmail) {
                                  return Promise.reject(new Error('Mật khẩu không được chứa tên email'));
                                }
                                if (!ev.isValid) {
                                  return Promise.reject(new Error('Mật khẩu chưa đạt đủ yêu cầu bảo mật bên dưới'));
                                }
                                return Promise.resolve();
                              },
                            },
                          ]}
                        >
                          <Input.Password
                            prefix={<LockOutlined style={{ color: '#9ca3af' }} />}
                            placeholder="Tối thiểu 8 ký tự, chữ hoa, số, ký tự đặc biệt"
                            autoComplete="new-password"
                          />
                        </Form.Item>

                        <PasswordStrengthMeter password={watchedPassword} email={watchedEmail} />

                        <Form.Item
                          name="confirmPassword"
                          label="Xác nhận mật khẩu"
                          dependencies={['password']}
                          rules={[
                            { required: true, message: 'Vui lòng nhập lại mật khẩu xác nhận' },
                            ({ getFieldValue }) => ({
                              validator(_, value: string) {
                                if (!value || getFieldValue('password') === value) {
                                  return Promise.resolve();
                                }
                                return Promise.reject(new Error('Mật khẩu xác nhận không khớp'));
                              },
                            }),
                          ]}
                        >
                          <Input.Password
                            prefix={<LockOutlined style={{ color: '#9ca3af' }} />}
                            placeholder="Nhập lại mật khẩu ở trên"
                            autoComplete="new-password"
                          />
                        </Form.Item>

                        <Form.Item
                          name="acceptTerms"
                          valuePropName="checked"
                          rules={[
                            {
                              validator: (_, val: boolean) =>
                                val
                                  ? Promise.resolve()
                                  : Promise.reject(new Error('Vui lòng đồng ý với Điều khoản sử dụng')),
                            },
                          ]}
                        >
                          <Checkbox>
                            Tôi đồng ý với{' '}
                            <a onClick={(e) => { e.preventDefault(); setTermsOpen(true); }}>
                              Điều khoản sử dụng &amp; Chính sách bảo mật
                            </a>{' '}
                            của 3DO Money.
                          </Checkbox>
                        </Form.Item>

                        <Button type="primary" htmlType="submit" block loading={loading} size="large">
                          Bắt đầu trải nghiệm miễn phí
                        </Button>
                      </Form>
                    </div>
                  ),
                },
              ]}
            />
          </Col>
        </Row>
      </div>

      <Typography.Text type="secondary" style={{ fontSize: 12, marginTop: 16 }}>
        © 2026 3DO Money · Phát triển bởi 3DO TECH
      </Typography.Text>

      <Modal
        title="Điều khoản sử dụng & Chính sách bảo mật — 3DO Money"
        open={termsOpen}
        onCancel={() => setTermsOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setTermsOpen(false)}>
            Đã hiểu
          </Button>,
        ]}
        width={600}
      >
        <Typography.Paragraph style={{ fontSize: 13 }}>
          <strong>1. Phạm vi dịch vụ:</strong> 3DO Money (thuộc hệ sinh thái 3DO TECH) cung cấp nền tảng tiếp nhận, chuẩn hóa và định tuyến thông báo biến động số dư sang nhóm Zalo do khách hàng tự cấu hình (BYOB).
        </Typography.Paragraph>
        <Typography.Paragraph style={{ fontSize: 13 }}>
          <strong>2. Bảo mật thông tin:</strong> Hệ thống không yêu cầu mật khẩu ngân hàng. Khóa Bot Zalo được mã hóa AES-256-GCM; mật khẩu tài khoản được băm PBKDF2-SHA256. Các thao tác xem/đổi khóa đều được ghi nhận trong Nhật ký bảo mật.
        </Typography.Paragraph>
        <Typography.Paragraph style={{ fontSize: 13, marginBottom: 0 }}>
          <strong>3. Gói trải nghiệm:</strong> Tài khoản đăng ký mới được kích hoạt Gói Trải nghiệm miễn phí đầy đủ tính năng trước khi nâng cấp gói doanh nghiệp.
        </Typography.Paragraph>
      </Modal>
    </div>
  );
}
