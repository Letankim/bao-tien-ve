import React from 'react';
import { Alert, Card, Descriptions, Space, Steps, Typography } from 'antd';
import { AndroidOutlined, ApiOutlined, BookOutlined, MobileOutlined, RobotOutlined } from '@ant-design/icons';
import { SectionTitle } from '../components/SectionTitle';

export function GuidePage() {
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <SectionTitle icon={<RobotOutlined />} title="1. Tạo Bot Zalo miễn phí (BYOB)" />
        <Steps
          direction="vertical"
          size="small"
          current={-1}
          items={[
            {
              title: 'Tạo Bot trên Zalo Bot Platform',
              description:
                'Truy cập bot.zaloplatforms.com hoặc Mini App Zalo Bot Creator, tạo bot mới (Gói Basic 0đ: tối đa 3 bot, 3.000 tin/tháng, 3 nhóm/bot) và lấy Bot Token.',
            },
            {
              title: 'Lưu Bot vào cửa hàng',
              description:
                'Mở mục Quản lý cửa hàng → chọn cửa hàng → tab Bot & Nhóm Zalo → Thêm Bot Zalo và dán Bot Token (được mã hóa AES-256-GCM).',
            },
            {
              title: 'Thêm Bot vào nhóm và liên kết bằng mã 6 số',
              description:
                'Trưởng nhóm Zalo bấm link mời bot vào nhóm. Tạo nhóm trong hệ thống để lấy mã 6 số rồi nhắn @tên-bot <mã-6-số> trong nhóm để hoàn tất.',
            },
          ]}
        />
      </Card>

      <Card size="small">
        <SectionTitle icon={<MobileOutlined />} title="2. Cấu hình iOS 27 Shortcuts (0đ, không cần SMS Banking)" />
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="Trên iPhone: vào Cài đặt → Thông báo → [App Ngân hàng] → Hiển thị bản xem trước (Show Previews) chọn Luôn luôn (Always) để đọc được biến động khi khóa màn hình."
        />
        <Descriptions bordered size="small" column={1}>
          <Descriptions.Item label="Bước 1">
            Mở app Phím tắt (Shortcuts) → tab Tự động hóa (Automation) → bấm + → chọn Thông báo (Notification).
          </Descriptions.Item>
          <Descriptions.Item label="Bước 2">
            Chọn App ngân hàng (VCB Digibank, MB Bank, Techcombank, BIDV, ACB, TPBank, VPBank, MoMo...) và bật Chạy ngay lập tức (Run Immediately).
          </Descriptions.Item>
          <Descriptions.Item label="Bước 3">
            Thêm action Lấy nội dung của URL (Get Contents of URL) → Method POST → dán Endpoint iOS và Khóa API (Header x-api-key) từ tab Thông tin &amp; Kết nối.
          </Descriptions.Item>
          <Descriptions.Item label="Bước 4">
            Chọn Request Body = JSON với các trường: app, title, body, received_at gắn biến Notification tương ứng.
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small">
        <SectionTitle icon={<AndroidOutlined style={{ color: '#16a34a' }} />} title="3. Cấu hình Android với MacroDroid (0đ, chạy ngầm khi khóa màn hình)" />
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 12 }}
          message="Android đọc thông báo chạy nền chính thức (NotificationListenerService) rất ổn định ngay cả khi tắt màn hình. Chỉ cần 1 macro gom tất cả app ngân hàng là đủ dùng bản MacroDroid miễn phí."
        />
        <Descriptions bordered size="small" column={1}>
          <Descriptions.Item label="Bước 1">
            Cài MacroDroid từ Google Play (hoặc Automate / Tasker). Cấp quyền Truy cập thông báo (Notification Access) và chọn Pin: Không giới hạn (Unrestricted).
          </Descriptions.Item>
          <Descriptions.Item label="Bước 2">
            Tạo 1 Macro mới → Trigger: Device Events → Notification → Notification Received → chọn các app ngân hàng (VCB, MB, TCB, BIDV, ACB, TPBank, VPBank, MoMo...).
          </Descriptions.Item>
          <Descriptions.Item label="Bước 3">
            Action: Web Interactions → HTTP Request → Method POST → dán Endpoint Android (/api/ingest/android) và Headers: Content-Type: application/json, x-api-key: &lt;API_KEY_CUA_SHOP&gt;.
          </Descriptions.Item>
          <Descriptions.Item label="Bước 4">
            Content Body (JSON): dán mẫu JSON MacroDroid từ tab Thông tin &amp; Kết nối: &#123; &quot;app&quot;: &quot;&#123;not_app_name&#125;&quot;, &quot;title&quot;: &quot;&#123;not_title&#125;&quot;, &quot;body&quot;: &quot;&#123;notification&#125;&quot; &#125;.
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small">
        <SectionTitle icon={<ApiOutlined />} title="4. Kết nối dự phòng SePay & Casso v2" />
        <Descriptions bordered size="small" column={1}>
          <Descriptions.Item label="SePay Webhook">
            Chọn xác thực API Key (Header Authorization: Apikey &lt;key&gt;), dán SePay Webhook URL và API Key của cửa hàng.
          </Descriptions.Item>
          <Descriptions.Item label="Casso Webhook v2">
            Dán Casso Webhook URL và Key bảo mật. Hệ thống tự xác thực chữ ký số X-Casso-Signature (HMAC-SHA512) kèm chống phát lại trong 5 phút.
          </Descriptions.Item>
          <Descriptions.Item label="Chống trùng lặp (Dedup)">
            <Typography.Text type="secondary">
              Hệ thống tự động khử trùng theo mã tham chiếu ngân hàng hoặc hash (chiều + số tiền + 4 số cuối TK + nội dung + phút giao dịch).
            </Typography.Text>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small">
        <SectionTitle icon={<BookOutlined />} title="5. Lưu ý vận hành thực tế" />
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          • Nên tắt tùy chọn <strong>Hiển thị số dư</strong> đối với nhóm Zalo thu ngân để bảo mật số dư tài khoản chính.
          <br />• Thiết bị iPhone chạy iOS 27 hoặc Android cần duy trì pin và kết nối mạng ổn định; chỉ bật Show Previews = Always / quyền đọc thông báo cho app ngân hàng, không áp dụng cho SMS OTP.
        </Typography.Paragraph>
      </Card>
    </Space>
  );
}
