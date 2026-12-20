import React, { useState } from 'react';
import { App, Button, Popconfirm, Space, Typography } from 'antd';
import { CopyOutlined, EyeInvisibleOutlined, EyeOutlined, SyncOutlined } from '@ant-design/icons';
import { apiRequest } from '../api/client';
import { copyToClipboard } from '../utils/format';

interface SecretFieldProps {
  shopId: string;
  target: 'ingest' | 'sepay' | 'casso';
  maskedValue: string | null;
  onRotated: (newMasked: string | null) => void;
}

export function SecretField({ shopId, target, maskedValue, onRotated }: SecretFieldProps) {
  const { message } = App.useApp();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleReveal = async () => {
    if (revealed) {
      setRevealed(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ target: string; value: string }>(
        `/api/shops/${shopId}/keys/reveal`,
        { method: 'POST', body: { target } },
      );
      setRevealed(res.value);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể hiển thị khóa');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    let val = revealed;
    if (!val) {
      setLoading(true);
      try {
        const res = await apiRequest<{ target: string; value: string }>(
          `/api/shops/${shopId}/keys/reveal`,
          { method: 'POST', body: { target } },
        );
        val = res.value;
      } catch (err) {
        message.error(err instanceof Error ? err.message : 'Không thể lấy khóa');
        setLoading(false);
        return;
      }
      setLoading(false);
    }
    const ok = await copyToClipboard(val);
    if (ok) {
      message.success('Đã sao chép khóa bí mật');
    } else {
      message.warning('Trình duyệt chặn tự động sao chép, hãy nhấn Hiện để copy');
    }
  };

  const handleRotate = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ target: string; value: string; masked: string | null }>(
        `/api/shops/${shopId}/keys/rotate`,
        { method: 'POST', body: { target } },
      );
      setRevealed(res.value);
      onRotated(res.masked);
      message.success('Đã cấp khóa mới. Hãy cập nhật lại trên iPhone/Webhook!');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đổi khóa thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Space wrap>
      <Typography.Text code style={{ fontSize: 12 }}>
        {revealed ?? maskedValue ?? '(Chưa có)'}
      </Typography.Text>
      <Button
        size="small"
        icon={revealed ? <EyeInvisibleOutlined /> : <EyeOutlined />}
        loading={loading}
        onClick={() => void handleReveal()}
      >
        {revealed ? 'Ẩn' : 'Hiện'}
      </Button>
      <Button size="small" type="primary" icon={<CopyOutlined />} loading={loading} onClick={() => void handleCopy()}>
        Sao chép
      </Button>
      <Popconfirm
        title="Đổi khóa bí mật mới?"
        description="Khóa cũ sẽ ngừng hoạt động ngay lập tức."
        okText="Đổi khóa"
        cancelText="Hủy"
        onConfirm={() => void handleRotate()}
      >
        <Button size="small" icon={<SyncOutlined />} loading={loading}>
          Đổi khóa
        </Button>
      </Popconfirm>
    </Space>
  );
}
