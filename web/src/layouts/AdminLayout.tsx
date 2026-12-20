import React, { useMemo, useState } from 'react';
import {
  Badge,
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Popover,
  Space,
  Tag,
  Typography,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  AppstoreOutlined,
  AuditOutlined,
  BellOutlined,
  BookOutlined,
  CloseOutlined,
  DashboardOutlined,
  DownOutlined,
  HistoryOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  ShopOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';
import type { OverviewAlert } from '../types';
import { formatVnTodayHeader } from '../utils/format';
import { getMeta, PLAN_META } from '../utils/labels';

const { Header, Sider, Content, Footer } = Layout;

interface AdminLayoutProps {
  alerts?: OverviewAlert[];
}

export function AdminLayout({ alerts = [] }: AdminLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const isSmallMobile = screens.sm === false;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const selectedKey = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith('/admin')) return '/admin';
    if (p.startsWith('/shops')) return '/shops';
    if (p.startsWith('/transactions')) return '/transactions';
    if (p.startsWith('/audit-logs')) return '/audit-logs';
    if (p.startsWith('/guide')) return '/guide';
    if (p.startsWith('/account')) return '/account';
    return '/';
  }, [location.pathname]);

  const breadcrumbItems = useMemo(() => {
    const items: Array<{ title: React.ReactNode }> = [
      { title: <a onClick={() => navigate('/')}>Trang chủ</a> },
    ];
    if (location.pathname.startsWith('/admin')) {
      items.push({ title: 'Quản trị hệ thống' });
    } else if (location.pathname.startsWith('/shops/')) {
      items.push({ title: <a onClick={() => navigate('/shops')}>Quản lý cửa hàng</a> });
      items.push({ title: 'Chi tiết cửa hàng' });
    } else if (location.pathname === '/shops') {
      items.push({ title: 'Quản lý cửa hàng' });
    } else if (location.pathname === '/transactions') {
      items.push({ title: 'Lịch sử giao dịch' });
    } else if (location.pathname === '/audit-logs') {
      items.push({ title: 'Nhật ký bảo mật' });
    } else if (location.pathname === '/guide') {
      items.push({ title: 'Tài liệu tích hợp' });
    } else if (location.pathname === '/account') {
      items.push({ title: 'Tài khoản & Gói dịch vụ' });
    } else {
      items.push({ title: 'Tổng quan' });
    }
    return items;
  }, [location.pathname, navigate]);

  const menuItems: MenuProps['items'] = [
    { key: '/', icon: <DashboardOutlined />, label: 'Tổng quan' },
    { key: '/shops', icon: <ShopOutlined />, label: 'Quản lý cửa hàng' },
    { key: '/transactions', icon: <HistoryOutlined />, label: 'Lịch sử giao dịch' },
    { key: '/audit-logs', icon: <AuditOutlined />, label: 'Nhật ký bảo mật' },
    { key: '/guide', icon: <BookOutlined />, label: 'Tài liệu tích hợp' },
    { key: '/account', icon: <UserOutlined />, label: 'Tài khoản & Gói dịch vụ' },
    ...(user?.role === 'admin'
      ? [{ key: '/admin', icon: <TeamOutlined />, label: 'Quản trị hệ thống' }]
      : []),
  ];

  const planMeta = getMeta(PLAN_META, user?.plan ?? 'trial');

  const userMenu: MenuProps['items'] = [
    {
      key: 'summary',
      disabled: true,
      label: (
        <div style={{ lineHeight: 1.35, minWidth: 180 }}>
          <div style={{ fontWeight: 600, color: '#111827' }}>{user?.name}</div>
          {user?.business_name ? (
            <div style={{ fontSize: 12, color: '#6b7280' }}>{user.business_name}</div>
          ) : null}
          <Space size={4} wrap style={{ marginTop: 4 }}>
            <Tag color={planMeta.color} style={{ marginInlineEnd: 0 }}>
              {planMeta.label}
            </Tag>
            {user?.role === 'admin' ? (
              <Tag color="magenta" style={{ marginInlineEnd: 0 }}>
                Quản trị viên
              </Tag>
            ) : null}
          </Space>
        </div>
      ),
    },
    { type: 'divider' },
    {
      key: 'account',
      icon: <UserOutlined />,
      label: 'Tài khoản & Gói dịch vụ',
      onClick: () => navigate('/account'),
    },
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: 'Đăng xuất',
      danger: true,
      onClick: () => void logout().then(() => navigate('/login')),
    },
  ];

  const alertContent = (
    <div style={{ width: 'min(320px, calc(100vw - 32px))' }}>
      {alerts.length === 0 ? (
        <Typography.Text type="secondary">Không có cảnh báo vận hành.</Typography.Text>
      ) : (
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          {alerts.map((a) => (
            <div
              key={a.id}
              style={{
                padding: 8,
                borderRadius: 6,
                background: a.type === 'error' ? '#fef2f2' : '#fffbeb',
                border: `1px solid ${a.type === 'error' ? '#fecaca' : '#fde68a'}`,
                cursor: 'pointer',
              }}
              onClick={() => navigate(`/shops/${a.shopId}`)}
            >
              <div style={{ fontWeight: 600, fontSize: 12 }}>{a.title}</div>
              <div style={{ fontSize: 11, color: '#6b7280' }}>{a.description}</div>
            </div>
          ))}
        </Space>
      )}
    </div>
  );

  const handleMenuClick: MenuProps['onClick'] = ({ key }) => {
    navigate(key);
    if (isMobile) {
      setMobileDrawerOpen(false);
    }
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header className="portal-header">
        <div className="portal-header-left">
          {isMobile ? (
            <Button
              type="text"
              aria-label="Mở menu"
              icon={<MenuOutlined style={{ fontSize: 18 }} />}
              onClick={() => setMobileDrawerOpen(true)}
            />
          ) : null}
          <div
            style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}
            onClick={() => navigate('/')}
          >
            <BrandLogo hideSubtitle={isSmallMobile} />
          </div>
        </div>

        <div className="portal-header-right">
          <Popover
            content={alertContent}
            title="Cảnh báo hệ thống"
            trigger="click"
            placement="bottomRight"
          >
            <Badge count={alerts.length} size="small">
              <Button
                type="text"
                aria-label="Thông báo"
                style={{ width: 36, height: 36, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                icon={<BellOutlined style={{ fontSize: 17 }} />}
              />
            </Badge>
          </Popover>

          <Dropdown menu={{ items: userMenu }} trigger={['click']} placement="bottomRight">
            <Button
              type="text"
              style={{
                height: 36,
                padding: '0 8px',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <Space size={8} align="center">
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: '#111827',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    flexShrink: 0,
                  }}
                >
                  <UserOutlined style={{ fontSize: 13 }} />
                </div>
                {!isSmallMobile ? (
                  <span
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      maxWidth: 180,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      display: 'inline-block',
                      lineHeight: 1.2,
                    }}
                  >
                    {user?.name || user?.email}
                  </span>
                ) : null}
                <DownOutlined style={{ fontSize: 10, color: '#6b7280' }} />
              </Space>
            </Button>
          </Dropdown>
        </div>
      </Header>

      <Layout>
        {!isMobile ? (
          <Sider
            width={255}
            collapsedWidth={64}
            collapsed={collapsed}
            breakpoint="lg"
            onCollapse={(val) => setCollapsed(val)}
            className="portal-sider"
          >
            <div className={`sider-crimson-bar ${collapsed ? 'is-collapsed' : ''}`}>
              {!collapsed ? (
                <Space size={8}>
                  <AppstoreOutlined />
                  <span>Chức năng</span>
                </Space>
              ) : null}
              <Button
                type="text"
                size="small"
                aria-label="Thu gọn menu"
                style={{ color: '#ffffff' }}
                icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                onClick={() => setCollapsed(!collapsed)}
              />
            </div>
            <Menu
              mode="inline"
              selectedKeys={[selectedKey]}
              items={menuItems}
              style={{ borderRight: 0, marginTop: 4 }}
              onClick={handleMenuClick}
            />
          </Sider>
        ) : (
          <Drawer
            placement="left"
            open={mobileDrawerOpen}
            onClose={() => setMobileDrawerOpen(false)}
            width={260}
            styles={{ body: { padding: 0 }, header: { display: 'none' } }}
          >
            <div className="sider-crimson-bar">
              <Space size={8}>
                <AppstoreOutlined />
                <span>Chức năng</span>
              </Space>
              <Button
                type="text"
                size="small"
                aria-label="Đóng menu"
                style={{ color: '#ffffff' }}
                icon={<CloseOutlined />}
                onClick={() => setMobileDrawerOpen(false)}
              />
            </div>
            <Menu
              mode="inline"
              selectedKeys={[selectedKey]}
              items={menuItems}
              style={{ borderRight: 0, marginTop: 4 }}
              onClick={handleMenuClick}
            />
          </Drawer>
        )}

        <Layout style={{ minWidth: 0 }}>
          <div className="breadcrumb-strip">
            <Breadcrumb items={breadcrumbItems} />
            <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
              {formatVnTodayHeader()}
            </Typography.Text>
          </div>
          <Content className="portal-content">
            <Outlet />
          </Content>
          <Footer className="portal-footer">
            © 2026 3DO Money · Sản phẩm thuộc hệ sinh thái công nghệ 3DO TECH
          </Footer>
        </Layout>
      </Layout>
    </Layout>
  );
}
