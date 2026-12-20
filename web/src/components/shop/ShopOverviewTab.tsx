import React from 'react';
import { App, Button, Card, Col, Descriptions, Grid, Input, Row, Space, Tag, Typography } from 'antd';
import {
  ApiOutlined,
  CheckCircleFilled,
  CopyOutlined,
  InfoCircleOutlined,
  ShopOutlined,
} from '@ant-design/icons';
import type { ShopDetailData } from '../../types';
import { copyToClipboard, formatVnDateTime, formatVnd } from '../../utils/format';
import { SecretField } from '../SecretField';
import { SectionTitle } from '../SectionTitle';
import { QuickDeviceSetupCard } from './QuickDeviceSetupCard';

interface Props {
  detail: ShopDetailData;
  onRefresh: () => void;
}

export function ShopOverviewTab({ detail, onRefresh }: Props) {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const descLayout = screens.md === false ? 'vertical' : 'horizontal';
  const { shop, bots, groups, stats, origin } = detail;

  const iosEndpoint = `${origin}/api/ingest/ios`;
  const androidEndpoint = `${origin}/api/ingest/android`;
  const sepayEndpoint = `${origin}/api/webhooks/sepay/${shop.id}`;
  const cassoEndpoint = `${origin}/api/webhooks/casso/${shop.id}`;

  const iosBodySample = JSON.stringify(
    {
      app: 'VCB Digibank',
      title: '[Notification Title]',
      body: '[Notification Body]',
      received_at: '[Current Date ISO]',
    },
    null,
    2,
  );

  const androidBodySample = JSON.stringify(
    {
      app: '{not_app_name}',
      title: '{not_title}',
      body: '{notification}',
    },
    null,
    2,
  );

  const copyText = async (val: string, label: string) => {
    const ok = await copyToClipboard(val);
    if (ok) message.success(`Đã sao chép ${label}`);
    else message.warning('Không thể tự động sao chép');
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* Identity header card matching reference layout */}
      <Card size="small" style={{ borderColor: '#e5e7eb' }}>
        <Row gutter={[16, 16]} align="middle">
          <Col xs={24} md={14}>
            <Space align="start" size={14}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 8,
                  border: '1px solid #e5e7eb',
                  background: '#fef2f2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#b91c1c',
                  fontSize: 24,
                  flexShrink: 0,
                }}
              >
                <ShopOutlined />
              </div>
              <div style={{ minWidth: 0 }}>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {shop.name}
                </Typography.Title>
                <Typography.Text type="secondary" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                  Mã cửa hàng: <Typography.Text code>{shop.id}</Typography.Text>
                </Typography.Text>
                <div style={{ marginTop: 6 }}>
                  <Space size={[4, 4]} wrap>
                    <Tag color={shop.is_active === 1 ? 'success' : 'default'}>
                      {shop.is_active === 1 ? 'Đang hoạt động' : 'Đang tạm khóa'}
                    </Tag>
                    <Tag color="blue">{bots.length} Bot Zalo</Tag>
                    <Tag color="purple">{groups.length} Nhóm</Tag>
                  </Space>
                </div>
              </div>
            </Space>
          </Col>

          <Col xs={24} md={10}>
            <Descriptions size="small" column={1} labelStyle={{ width: 140, color: '#6b7280' }}>
              <Descriptions.Item label="Tiền vào hôm nay">
                <Typography.Text strong style={{ color: '#16a34a' }}>
                  +{formatVnd(stats.todayInAmount)} đ ({stats.todayInCount} GD)
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Tổng lũy kế">
                <Typography.Text strong>+{formatVnd(stats.totalInAmount)} đ</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Ngày khởi tạo">
                {formatVnDateTime(shop.created_at)}
              </Descriptions.Item>
            </Descriptions>
          </Col>
        </Row>
      </Card>

      {/* Quick 1-click device onboarding wizard */}
      <QuickDeviceSetupCard detail={detail} />

      {/* Integration endpoints & secrets */}
      <Card size="small">
        <SectionTitle
          icon={<CheckCircleFilled style={{ color: '#16a34a' }} />}
          title="Thông tin kết nối API & Webhook"
        />
        <Descriptions bordered size="small" layout={descLayout} column={{ xs: 1, lg: 2 }}>
          <Descriptions.Item label="Endpoint iOS 27 Shortcuts" span={2}>
            <Space.Compact style={{ width: '100%' }}>
              <Input readOnly value={iosEndpoint} style={{ fontFamily: 'monospace', fontSize: 12 }} />
              <Button
                type="primary"
                icon={<CopyOutlined />}
                onClick={() => void copyText(iosEndpoint, 'Endpoint iOS')}
              >
                {screens.sm === false ? 'Sao chép' : 'Sao chép Endpoint'}
              </Button>
            </Space.Compact>
          </Descriptions.Item>
          <Descriptions.Item label="Khóa API (Header x-api-key)" span={2}>
            <SecretField
              shopId={shop.id}
              target="ingest"
              maskedValue={shop.ingest_api_key_masked}
              onRotated={() => onRefresh()}
            />
          </Descriptions.Item>
          <Descriptions.Item label="Body JSON mẫu (iOS 27)" span={2}>
            <Space direction="vertical" style={{ width: '100%' }} size={6}>
              <Input.TextArea
                readOnly
                rows={4}
                value={iosBodySample}
                style={{ fontFamily: 'monospace', fontSize: 12, background: '#fafafa' }}
              />
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => void copyText(iosBodySample, 'JSON Body mẫu')}
              >
                Sao chép JSON mẫu
              </Button>
            </Space>
          </Descriptions.Item>

          <Descriptions.Item label="Endpoint Android (MacroDroid)" span={2}>
            <Space.Compact style={{ width: '100%' }}>
              <Input readOnly value={androidEndpoint} style={{ fontFamily: 'monospace', fontSize: 12 }} />
              <Button
                type="primary"
                icon={<CopyOutlined />}
                onClick={() => void copyText(androidEndpoint, 'Endpoint Android')}
              >
                {screens.sm === false ? 'Sao chép' : 'Sao chép Endpoint'}
              </Button>
            </Space.Compact>
          </Descriptions.Item>
          <Descriptions.Item label="Body JSON mẫu (MacroDroid)" span={2}>
            <Space direction="vertical" style={{ width: '100%' }} size={6}>
              <Input.TextArea
                readOnly
                rows={4}
                value={androidBodySample}
                style={{ fontFamily: 'monospace', fontSize: 12, background: '#fafafa' }}
              />
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => void copyText(androidBodySample, 'JSON MacroDroid')}
              >
                Sao chép JSON MacroDroid
              </Button>
            </Space>
          </Descriptions.Item>

          <Descriptions.Item label="Webhook SePay URL">
            <Space.Compact style={{ width: '100%' }}>
              <Input readOnly value={sepayEndpoint} style={{ fontFamily: 'monospace', fontSize: 12 }} />
              <Button icon={<CopyOutlined />} onClick={() => void copyText(sepayEndpoint, 'SePay URL')} />
            </Space.Compact>
          </Descriptions.Item>
          <Descriptions.Item label="Khóa SePay (API Key)">
            <SecretField
              shopId={shop.id}
              target="sepay"
              maskedValue={shop.sepay_api_key_masked}
              onRotated={() => onRefresh()}
            />
          </Descriptions.Item>

          <Descriptions.Item label="Webhook Casso v2 URL">
            <Space.Compact style={{ width: '100%' }}>
              <Input readOnly value={cassoEndpoint} style={{ fontFamily: 'monospace', fontSize: 12 }} />
              <Button icon={<CopyOutlined />} onClick={() => void copyText(cassoEndpoint, 'Casso URL')} />
            </Space.Compact>
          </Descriptions.Item>
          <Descriptions.Item label="Khóa bí mật Casso (HMAC-SHA512)">
            <SecretField
              shopId={shop.id}
              target="casso"
              maskedValue={shop.casso_secret_masked}
              onRotated={() => onRefresh()}
            />
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {/* General Shop Profile */}
      <Card size="small">
        <SectionTitle icon={<InfoCircleOutlined />} title="1. Thông tin chung cửa hàng" />
        <Descriptions bordered size="small" layout={descLayout} column={{ xs: 1, md: 2 }}>
          <Descriptions.Item label="Tên cửa hàng">{shop.name}</Descriptions.Item>
          <Descriptions.Item label="Mã định danh">{shop.id}</Descriptions.Item>
          <Descriptions.Item label="Mô tả / Ghi chú" span={2}>
            {shop.description || <Typography.Text type="secondary">Chưa cập nhật mô tả</Typography.Text>}
          </Descriptions.Item>
          <Descriptions.Item label="Bảo mật dữ liệu">
            <Space>
              <ApiOutlined style={{ color: '#16a34a' }} />
              <span>Token Bot mã hóa AES-256-GCM · Chống phát lại Casso 5 phút</span>
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="Trạng thái tiếp nhận">
            <Tag color={shop.is_active === 1 ? 'green' : 'red'}>
              {shop.is_active === 1 ? 'Cho phép nhận giao dịch' : 'Đã khóa tiếp nhận'}
            </Tag>
          </Descriptions.Item>
        </Descriptions>
      </Card>
    </Space>
  );
}
