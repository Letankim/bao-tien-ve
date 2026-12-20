import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  QRCode,
  Row,
  Space,
  Steps,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  AndroidOutlined,
  AppleOutlined,
  CheckCircleFilled,
  CopyOutlined,
  DownloadOutlined,
  ExportOutlined,
  LoadingOutlined,
  RadarChartOutlined,
  RocketOutlined,
} from '@ant-design/icons';
import { apiRequest } from '../../api/client';
import type { DeviceStatusData, ShopDetailData } from '../../types';
import { copyToClipboard, formatVnDateTime } from '../../utils/format';
import { SectionTitle } from '../SectionTitle';

interface Props {
  detail: ShopDetailData;
}

export function QuickDeviceSetupCard({ detail }: Props) {
  const { message } = App.useApp();
  const { shop, iosShortcutIcloudUrl } = detail;

  const [copyingKey, setCopyingKey] = useState(false);
  const [downloadingMacro, setDownloadingMacro] = useState(false);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusData | null>(null);
  const [pollingChannel, setPollingChannel] = useState<'ios' | 'android' | null>(null);
  const [pingMatched, setPingMatched] = useState<{ ios: boolean; android: boolean }>({
    ios: false,
    android: false,
  });

  const pollTimerRef = useRef<number | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (stopTimeoutRef.current !== null) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    setPollingChannel(null);
  }, []);

  const fetchDeviceStatus = useCallback(
    async (sinceIso?: string) => {
      try {
        const qs = sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : '';
        const res = await apiRequest<DeviceStatusData>(`/api/shops/${shop.id}/device-status${qs}`);
        setDeviceStatus(res);
        return res;
      } catch {
        return null;
      }
    },
    [shop.id],
  );

  useEffect(() => {
    void fetchDeviceStatus();
    return () => stopPolling();
  }, [fetchDeviceStatus, stopPolling]);

  const startLiveCheck = (channel: 'ios' | 'android') => {
    stopPolling();
    const sinceIso = new Date().toISOString();
    setPollingChannel(channel);
    setPingMatched((prev) => ({ ...prev, [channel]: false }));

    const runCheck = async () => {
      const res = await fetchDeviceStatus(sinceIso);
      if (!res) return;
      const hit = channel === 'ios' ? res.ios.recentHit : res.android.recentHit;
      if (hit) {
        setPingMatched((prev) => ({ ...prev, [channel]: true }));
        message.success(
          channel === 'ios'
            ? 'Đã nhận tín hiệu từ iPhone thành công!'
            : 'Đã nhận tín hiệu từ Android (MacroDroid) thành công!',
        );
        stopPolling();
      }
    };

    pollTimerRef.current = window.setInterval(() => {
      void runCheck();
    }, 3000);

    stopTimeoutRef.current = window.setTimeout(() => {
      stopPolling();
      message.info('Hết 90 giây chờ tín hiệu. Bạn có thể bấm kiểm tra lại bất cứ lúc nào.');
    }, 90_000);
  };

  const handleCopyApiKey = async () => {
    setCopyingKey(true);
    try {
      const res = await apiRequest<{ value: string }>(`/api/shops/${shop.id}/keys/reveal`, {
        method: 'POST',
        body: { target: 'ingest' },
      });
      const ok = await copyToClipboard(res.value);
      if (ok) {
        message.success('Đã sao chép Mã kết nối (API Key). Hãy dán vào bước cài đặt trên iPhone!');
      } else {
        message.warning('Không thể tự động sao chép, vui lòng dùng nút Hiện khóa bên dưới.');
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể lấy Mã kết nối');
    } finally {
      setCopyingKey(false);
    }
  };

  const handleDownloadMacro = async () => {
    setDownloadingMacro(true);
    try {
      const resp = await fetch(`/api/shops/${shop.id}/export/macrodroid`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => null);
        throw new Error(
          (errJson && typeof errJson === 'object' && 'error' in errJson
            ? String((errJson as { error?: unknown }).error)
            : null) || 'Không thể tải file cấu hình Android',
        );
      }
      const disposition = resp.headers.get('Content-Disposition') ?? '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] || '3do-money-android.macro';
      const blob = await resp.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      message.success(`Đã tải file ${filename}. Mở bằng ứng dụng MacroDroid để nhập ngay.`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Tải file thất bại');
    } finally {
      setDownloadingMacro(false);
    }
  };

  const renderStatusStrip = (channel: 'ios' | 'android') => {
    const info = channel === 'ios' ? deviceStatus?.ios : deviceStatus?.android;
    const matched = pingMatched[channel];
    const waiting = pollingChannel === channel;

    if (matched) {
      return (
        <Alert
          type="success"
          showIcon
          icon={<CheckCircleFilled />}
          message={
            channel === 'ios'
              ? 'Đã kết nối iPhone thành công!'
              : 'Đã kết nối Android (MacroDroid) thành công!'
          }
          description={
            info?.lastSeenAt
              ? `Tín hiệu mới nhất lúc ${formatVnDateTime(info.lastSeenAt)}. Từ giờ mọi biến động số dư sẽ tự động báo vào nhóm Zalo.`
              : undefined
          }
        />
      );
    }

    return (
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 6,
          border: '1px solid #e5e7eb',
          background: '#f9fafb',
        }}
      >
        <div style={{ fontSize: 13 }}>
          {waiting ? (
            <Space size={8}>
              <LoadingOutlined style={{ color: '#2563eb' }} />
              <span>
                Đang chờ tín hiệu từ {channel === 'ios' ? 'iPhone' : 'Android'} (tối đa 90 giây)...
              </span>
            </Space>
          ) : info?.lastSeenAt ? (
            <Space size={6} wrap>
              <Tag color="success" style={{ marginInlineEnd: 0 }}>
                Đã từng nhận tín hiệu
              </Tag>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Gần nhất: {formatVnDateTime(info.lastSeenAt)}
              </Typography.Text>
            </Space>
          ) : (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Chưa ghi nhận tín hiệu từ {channel === 'ios' ? 'iPhone' : 'Android'} cho cửa hàng này.
            </Typography.Text>
          )}
        </div>

        <Space size={8}>
          {waiting ? (
            <Button size="small" onClick={stopPolling}>
              Dừng chờ
            </Button>
          ) : (
            <Button
              size="small"
              icon={<RadarChartOutlined />}
              onClick={() => startLiveCheck(channel)}
            >
              {channel === 'ios' ? 'Bắt đầu chờ tín hiệu từ iPhone' : 'Kiểm tra tín hiệu Android'}
            </Button>
          )}
        </Space>
      </div>
    );
  };

  const iosTab = (
    <Space direction="vertical" size={14} style={{ width: '100%' }}>
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} md={16}>
          <Steps
            direction="vertical"
            size="small"
            current={-1}
            items={[
              {
                title: 'Sao chép Mã kết nối nhanh (API Key)',
                status: 'process',
                description: (
                  <Space direction="vertical" size={6} style={{ marginTop: 4 }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Dùng để dán vào 1 ô duy nhất khi thêm Phím tắt trên iPhone.
                    </Typography.Text>
                    <Button
                      icon={<CopyOutlined />}
                      loading={copyingKey}
                      onClick={() => void handleCopyApiKey()}
                    >
                      Sao chép Mã kết nối nhanh (API Key)
                    </Button>
                  </Space>
                ),
              },
              {
                title: 'Cài Phím tắt 3DO Money (1 chạm)',
                status: 'process',
                description: (
                  <Space direction="vertical" size={6} style={{ marginTop: 4 }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Mở trên iPhone hoặc quét mã QR bên cạnh → dán Mã kết nối vừa sao chép → bấm{' '}
                      <strong>Thêm Phím tắt</strong>.
                    </Typography.Text>
                    {iosShortcutIcloudUrl ? (
                      <Button
                        type="primary"
                        icon={<ExportOutlined />}
                        href={iosShortcutIcloudUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Cài Phím tắt 3DO Money (1 chạm)
                      </Button>
                    ) : (
                      <Tooltip title="Quản trị viên chưa cấu hình liên kết iCloud Shortcut trong /admin">
                        <Button type="primary" icon={<ExportOutlined />} disabled>
                          Cài Phím tắt 3DO Money (Chưa cấu hình link iCloud)
                        </Button>
                      </Tooltip>
                    )}
                  </Space>
                ),
              },
              {
                title: 'Gắn 1 Tự động hóa trên iPhone (20 giây)',
                status: 'process',
                description: (
                  <div style={{ fontSize: 12, color: '#4b5563', lineHeight: 1.65, marginTop: 2 }}>
                    <div>
                      1. Vào <strong>Cài đặt → Thông báo → [App ngân hàng] → Hiển thị bản xem trước: Luôn luôn</strong>.
                    </div>
                    <div>
                      2. Mở <strong>Phím tắt → Tự động hóa → + → Thông báo</strong> → chọn app ngân hàng →{' '}
                      <strong>Chạy ngay lập tức</strong>.
                    </div>
                    <div>
                      3. Chọn duy nhất 1 hành động: <strong>Chạy phím tắt: 3DO Money</strong> (truyền đầu vào là{' '}
                      <em>Notification</em>).
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </Col>
        <Col xs={24} md={8}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              borderRadius: 8,
              border: '1px solid #e5e7eb',
              background: '#fafafa',
              textAlign: 'center',
              gap: 10,
            }}
          >
            {iosShortcutIcloudUrl ? (
              <>
                <QRCode value={iosShortcutIcloudUrl} size={150} bordered={false} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Dùng camera iPhone quét mã QR để cài Phím tắt <strong>3DO Money</strong> trong 1 chạm.
                </Typography.Text>
              </>
            ) : (
              <Alert
                type="info"
                showIcon
                style={{ textAlign: 'left', width: '100%' }}
                message="Chưa có liên kết iCloud Shortcut"
                description="Quản trị viên cần dán liên kết iCloud Shortcut mẫu trong mục Quản trị hệ thống (/admin) để bật mã QR và nút cài 1 chạm."
              />
            )}
          </div>
        </Col>
      </Row>

      {renderStatusStrip('ios')}
    </Space>
  );

  const androidTab = (
    <Space direction="vertical" size={14} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="Tự động tạo file cài đặt riêng cho cửa hàng"
        description="Khác với iPhone, Android (MacroDroid) cho phép tải trực tiếp file .macro đã nhúng sẵn URL, API Key và danh sách 13 app ngân hàng Việt Nam."
      />

      <Steps
        direction="vertical"
        size="small"
        current={-1}
        items={[
          {
            title: 'Cài MacroDroid và cấp quyền thông báo',
            status: 'process',
            description: (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Tải <strong>MacroDroid</strong> trên Google Play → cấp quyền{' '}
                <strong>Truy cập thông báo (Notification Access)</strong> và tắt tối ưu pin cho ứng dụng.
              </Typography.Text>
            ),
          },
          {
            title: 'Tải file cấu hình tự động (.macro)',
            status: 'process',
            description: (
              <Space direction="vertical" size={6} style={{ marginTop: 4 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Mở file vừa tải bằng MacroDroid (hoặc vào <em>MacroDroid → Nhập / Xuất → Nhập</em>) là xong.
                </Typography.Text>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  loading={downloadingMacro}
                  onClick={() => void handleDownloadMacro()}
                >
                  Tải file cấu hình tự động (.macro)
                </Button>
              </Space>
            ),
          },
          {
            title: 'Bật Macro và kiểm tra kết nối',
            status: 'process',
            description: (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Gạt nút bật Macro <strong>3DO Money - {shop.name}</strong>, bấm chạy thử hoặc chờ giao dịch đầu tiên.
              </Typography.Text>
            ),
          },
        ]}
      />

      {renderStatusStrip('android')}
    </Space>
  );

  return (
    <Card size="small" style={{ borderColor: '#e5e7eb' }}>
      <SectionTitle
        icon={<RocketOutlined style={{ color: '#2563eb' }} />}
        title="Cài đặt nhanh thiết bị nhận thông báo (dưới 60 giây)"
      />
      <Tabs
        size="small"
        items={[
          {
            key: 'ios',
            label: (
              <span>
                <AppleOutlined /> iPhone (iOS 27 — 3 bước)
              </span>
            ),
            children: iosTab,
          },
          {
            key: 'android',
            label: (
              <span>
                <AndroidOutlined /> Android (MacroDroid — 1 chạm)
              </span>
            ),
            children: androidTab,
          },
        ]}
      />
    </Card>
  );
}
