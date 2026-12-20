import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { BugOutlined, ExperimentOutlined, ReloadOutlined } from '@ant-design/icons';
import { apiRequest } from '../../api/client';
import type { RawLogDto } from '../../types';
import { formatVnDateTime } from '../../utils/format';
import { DELIVERY_STATUS_META, getMeta, PARSE_STATUS_META, SOURCE_META } from '../../utils/labels';
import { SectionTitle } from '../SectionTitle';

const SAMPLES: Record<string, { app: string; body: string }> = {
  vcb: {
    app: 'VCB Digibank',
    body: 'So du TK VCB 101756548 +185,000 VND luc 14-12-2026 13:52:10. So du 12,500,000 VND. Ref VA:VA001 NGUYEN THI LAN chuyen tien dat hoa',
  },
  mb: {
    app: 'MB Bank',
    body: 'TK 0987654321|GD: +250,000VND 14/12/26 14:05 |SD: 5,000,000VND|ND: TRAN VAN MINH chuyen tien',
  },
  tcb: {
    app: 'Techcombank',
    body: '+ 150,000 VND Tài khoản: 19036548123 Số dư: 10,000,000 VND Nội dung: Thanh toan don hang',
  },
  momo: {
    app: 'MoMo',
    body: 'Bạn vừa nhận được 99.000đ từ NGUYEN THI A. Lời nhắn: tra tien hoa',
  },
  otp: {
    app: 'VCB Digibank',
    body: 'Ma OTP xac thuc giao dich cua quy khach la 482910. Khong chia se cho bat ky ai.',
  },
};

interface TestResult {
  status: 'processed' | 'duplicate' | 'ignored';
  messagePreview: string | null;
  deliveries: Array<{ groupName: string; status: string }>;
}

export function ShopTestLogsTab({ shopId }: { shopId: string }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const [logs, setLogs] = useState<RawLogDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [logsLoading, setLogsLoading] = useState(false);
  const [inspectLog, setInspectLog] = useState<RawLogDto | null>(null);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await apiRequest<{ items: RawLogDto[]; total: number }>(
        `/api/shops/${shopId}/raw-logs?page=${page}&pageSize=15`,
      );
      setLogs(res.items);
      setTotal(res.total);
    } finally {
      setLogsLoading(false);
    }
  }, [shopId, page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleRunTest = async (values: { app: string; body: string; dry_run: boolean }) => {
    setTesting(true);
    try {
      const res = await apiRequest<TestResult>(`/api/shops/${shopId}/test-ingest`, {
        method: 'POST',
        body: values,
      });
      setTestResult(res);
      if (!values.dry_run) {
        void loadLogs();
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Chạy thử thất bại');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <SectionTitle icon={<ExperimentOutlined />} title="Kiểm thử phân tích thông báo & Xem trước Zalo" />
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            preset: 'vcb',
            app: SAMPLES.vcb.app,
            body: SAMPLES.vcb.body,
            dry_run: true,
          }}
          onFinish={(v) => void handleRunTest(v)}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            <Form.Item label="Mẫu thông báo ngân hàng" name="preset">
              <Select
                onChange={(k: string) => {
                  const s = SAMPLES[k];
                  if (s) form.setFieldsValue({ app: s.app, body: s.body });
                }}
                options={[
                  { label: 'Vietcombank (tiền vào + VA001)', value: 'vcb' },
                  { label: 'MB Bank (tiền vào)', value: 'mb' },
                  { label: 'Techcombank (tiền vào)', value: 'tcb' },
                  { label: 'MoMo (tiền vào)', value: 'momo' },
                  { label: 'Tin nhắn OTP (sẽ bị bỏ qua)', value: 'otp' },
                ]}
              />
            </Form.Item>
            <Form.Item label="Tên ứng dụng" name="app">
              <Input />
            </Form.Item>
          </div>
          <Form.Item
            label="Nội dung thông báo đẩy"
            name="body"
            rules={[{ required: true, message: 'Nhập nội dung thông báo' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space wrap>
            <Form.Item name="dry_run" valuePropName="checked" style={{ marginBottom: 0 }}>
              <Checkbox>Chỉ xem trước định dạng (không lưu dữ liệu và không gửi tin nhắn thật)</Checkbox>
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={testing}>
              Kiểm tra phân tích
            </Button>
          </Space>
        </Form>

        {testResult ? (
          <div style={{ marginTop: 16 }}>
            {testResult.status === 'ignored' ? (
              <Alert
                type="warning"
                showIcon
                message="Thông báo bị bỏ qua vì không phải biến động số dư hợp lệ (VD: OTP, quảng cáo)."
              />
            ) : (
              <div>
                <Alert
                  type="success"
                  showIcon
                  message={`Trạng thái: ${getMeta(PARSE_STATUS_META, testResult.status).label} (${
                    testResult.deliveries
                      .map((d) => `${d.groupName}: ${getMeta(DELIVERY_STATUS_META, d.status).label}`)
                      .join(', ') || 'Chưa có nhóm khớp cấu hình'
                  })`}
                  style={{ marginBottom: 12 }}
                />
                {testResult.messagePreview ? (
                  <div className="zalo-preview-bubble">{testResult.messagePreview}</div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </Card>

      <Card size="small">
        <SectionTitle
          icon={<BugOutlined />}
          title="Nhật ký dữ liệu gốc (dùng đối chiếu khi ngân hàng thay đổi mẫu thông báo)"
          extra={
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadLogs()} loading={logsLoading}>
              Làm mới
            </Button>
          }
        />
        <Table<RawLogDto>
          size="small"
          rowKey="id"
          loading={logsLoading}
          scroll={{ x: 'max-content' }}
          dataSource={logs}
          pagination={{
            current: page,
            pageSize: 15,
            total,
            onChange: (p) => setPage(p),
          }}
          columns={[
            {
              title: 'Thời gian',
              dataIndex: 'created_at',
              width: 150,
              render: (v: string) => formatVnDateTime(v),
            },
            {
              title: 'Nguồn',
              dataIndex: 'source',
              width: 130,
              render: (v: string) => {
                const sm = getMeta(SOURCE_META, v);
                return <Tag color={sm.color}>{sm.label}</Tag>;
              },
            },
            {
              title: 'Trạng thái',
              dataIndex: 'parse_status',
              width: 130,
              render: (v: string) => {
                const pm = getMeta(PARSE_STATUS_META, v);
                return <Tag color={pm.color}>{pm.label}</Tag>;
              },
            },
            {
              title: 'Ghi chú / Payload',
              render: (_, row) => (
                <div>
                  {row.error_message ? (
                    <div style={{ color: '#dc2626', fontSize: 12 }}>{row.error_message}</div>
                  ) : null}
                  <Typography.Text code style={{ fontSize: 11 }}>
                    {row.payload_json.slice(0, 120)}
                    {row.payload_json.length > 120 ? '...' : ''}
                  </Typography.Text>
                </div>
              ),
            },
            {
              title: '',
              width: 90,
              render: (_, row) => (
                <Button size="small" onClick={() => setInspectLog(row)}>
                  Chi tiết
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title="Chi tiết dữ liệu gốc"
        open={Boolean(inspectLog)}
        onCancel={() => setInspectLog(null)}
        footer={null}
        width={680}
      >
        {inspectLog ? (
          <pre style={{ background: '#f9fafb', padding: 12, borderRadius: 6, overflowX: 'auto', fontSize: 12 }}>
            {inspectLog.payload_json}
          </pre>
        ) : null}
      </Modal>
    </Space>
  );
}
