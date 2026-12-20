import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  hideSubtitle?: boolean;
  size?: 'default' | 'lg';
}

export function BrandLogo({ compact = false, hideSubtitle = false, size = 'default' }: BrandLogoProps) {
  const iconSize = size === 'lg' ? 40 : 34;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size === 'lg' ? 12 : 10, lineHeight: 1.15 }}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, display: 'block' }}
      >
        <rect width="36" height="36" rx="7" fill="#111827" />
        {/* Clean angular 3 + D monogram inspired by 3DO TECH identity */}
        <path
          d="M7.2 9.8H14.8L16.3 12.1L14.2 15.6L16.6 18.6L14.6 22.8H7.2V19.6H12.4L13.1 18.3L10.7 16.4V14.4L12.7 12.9H7.2V9.8Z"
          fill="#FFFFFF"
        />
        <path
          d="M17.8 9.8H21.9C26.1 9.8 29 12.6 29 16.3C29 20 26.1 22.8 21.9 22.8H17.8V19.6H21.7C24 19.6 25.5 18.3 25.5 16.3C25.5 14.3 24 13 21.7 13H17.8V9.8Z"
          fill="#FFFFFF"
        />
        {/* Subtle crimson accent bar distinguishing 3DO Money */}
        <rect x="7.2" y="27.2" width="21.6" height="2.8" rx="1.4" fill="#B91C1C" />
      </svg>

      {!compact ? (
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 }}>
          <span
            style={{
              fontSize: size === 'lg' ? 20 : 16,
              letterSpacing: -0.3,
              whiteSpace: 'nowrap',
              lineHeight: 1.15,
              display: 'inline-flex',
              alignItems: 'baseline',
              gap: 4,
            }}
          >
            <span style={{ fontWeight: 800, color: '#111827' }}>3DO</span>
            <span style={{ fontWeight: 700, color: '#b91c1c' }}>Money</span>
          </span>
          {!hideSubtitle ? (
            <span
              style={{
                fontSize: size === 'lg' ? 11 : 10,
                fontWeight: 600,
                color: '#6b7280',
                letterSpacing: 0.6,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                marginTop: 2,
              }}
            >
              by 3DO TECH
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
