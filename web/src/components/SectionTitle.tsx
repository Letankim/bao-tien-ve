import React from 'react';

interface SectionTitleProps {
  icon: React.ReactNode;
  title: string;
  extra?: React.ReactNode;
}

export function SectionTitle({ icon, title, extra }: SectionTitleProps) {
  return (
    <div className="section-title-bar" style={{ justifyContent: 'space-between' }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <span style={{ color: '#b91c1c', fontSize: 15, display: 'inline-flex' }}>{icon}</span>
        <span>{title}</span>
      </span>
      {extra ?? null}
    </div>
  );
}
