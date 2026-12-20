import React from 'react';
import { CheckCircleFilled, MinusCircleOutlined } from '@ant-design/icons';

const COMMON_WEAK = new Set([
  'password1!',
  'password123!',
  'admin123!',
  'admin@123',
  'qwerty123!',
  '12345678a!',
  '3domoney1!',
  '3dotech1!',
  'matkhau123!',
  'welcome1!',
  'letmein1!',
]);

export interface PasswordEvaluation {
  score: number; // 0..4
  label: string;
  color: string;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    digit: boolean;
    special: boolean;
    noEdgeSpace: boolean;
    notEmail: boolean;
    notCommon: boolean;
  };
  isValid: boolean;
}

export function evaluatePassword(password: string, email = ''): PasswordEvaluation {
  const local = email.trim().toLowerCase().split('@')[0] ?? '';
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: /[^A-Za-z0-9\s]/.test(password),
    noEdgeSpace: password.length > 0 ? password === password.trim() : true,
    notEmail: local.length < 3 ? true : !password.toLowerCase().includes(local),
    notCommon: password.length === 0 ? true : !COMMON_WEAK.has(password.toLowerCase()),
  };

  let score = 0;
  if (checks.length) score += 1;
  if (checks.upper && checks.lower) score += 1;
  if (checks.digit) score += 1;
  if (checks.special && password.length >= 10) score += 1;
  else if (checks.special && checks.notCommon && checks.notEmail && checks.length && checks.upper && checks.lower && checks.digit) score = 4;

  if (!checks.notCommon || !checks.notEmail || !checks.noEdgeSpace) {
    score = Math.min(score, 1);
  }

  const levels = [
    { label: 'Chưa đạt', color: '#dc2626' },
    { label: 'Yếu', color: '#dc2626' },
    { label: 'Trung bình', color: '#d97706' },
    { label: 'Khá', color: '#2563eb' },
    { label: 'Mạnh', color: '#16a34a' },
  ];
  const lvl = levels[Math.min(4, Math.max(0, score))];

  const isValid =
    checks.length &&
    checks.upper &&
    checks.lower &&
    checks.digit &&
    checks.special &&
    checks.noEdgeSpace &&
    checks.notEmail &&
    checks.notCommon;

  return { score, label: lvl.label, color: lvl.color, checks, isValid };
}

interface PasswordStrengthMeterProps {
  password: string;
  email?: string;
}

export function PasswordStrengthMeter({ password, email }: PasswordStrengthMeterProps) {
  if (!password) return null;
  const ev = evaluatePassword(password, email);

  const items = [
    { ok: ev.checks.length, text: 'Tối thiểu 8 ký tự' },
    { ok: ev.checks.upper, text: 'Chữ in hoa (A-Z)' },
    { ok: ev.checks.lower, text: 'Chữ thường (a-z)' },
    { ok: ev.checks.digit, text: 'Chữ số (0-9)' },
    { ok: ev.checks.special, text: 'Ký tự đặc biệt (!@#$...)' },
    { ok: ev.checks.notEmail && ev.checks.notCommon, text: 'Không trùng email / dễ đoán' },
  ];

  return (
    <div
      style={{
        marginTop: -6,
        marginBottom: 14,
        padding: '10px 12px',
        background: '#fafafa',
        border: '1px solid #e5e7eb',
        borderRadius: 6,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: '#4b5563', fontWeight: 500 }}>Độ mạnh mật khẩu</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: ev.color }}>{ev.label}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginBottom: 8 }}>
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            style={{
              height: 4,
              borderRadius: 2,
              background: ev.score >= idx ? ev.color : '#e5e7eb',
            }}
          />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '4px 10px' }}>
        {items.map((item) => (
          <div
            key={item.text}
            style={{
              fontSize: 11.5,
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              color: item.ok ? '#15803d' : '#6b7280',
            }}
          >
            {item.ok ? (
              <CheckCircleFilled style={{ fontSize: 11, color: '#16a34a' }} />
            ) : (
              <MinusCircleOutlined style={{ fontSize: 11, color: '#9ca3af' }} />
            )}
            <span>{item.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
