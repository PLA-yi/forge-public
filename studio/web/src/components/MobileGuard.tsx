'use client';
import { useEffect, useState } from 'react';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

export default function MobileGuard({ children }: { children: React.ReactNode }) {
  const [isMobile, setIsMobile] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    setChecked(true);
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  if (!checked) return null;

  if (isMobile) {
    return (
      <div style={{
        background: S.bg, fontFamily: S.sans, color: S.navy,
        position: 'fixed', inset: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32,
      }}>
        <div style={{ textAlign: 'center', maxWidth: 280, marginTop: -60 }}>
          <svg width="40" height="40" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter" style={{ marginBottom: 20 }}>
            <rect x="2" y="2" width="28" height="28" rx="2"/>
            <path d="M9 22V10h10M9 16h8" fill="none"/>
            <line x1="22" y1="10" x2="22" y2="22"/>
          </svg>
          <h1 style={{ fontFamily: S.serif, fontSize: 22, fontWeight: 700, margin: '0 0 12px' }}>FORGE</h1>
          <p style={{ fontSize: 15, color: S.navy, fontWeight: 600, margin: '0 0 8px' }}>请在电脑或 iPad 上打开</p>
          <p style={{ fontSize: 13, color: S.gray, lineHeight: 1.7, margin: '0 0 24px' }}>
            FORGE 是专业的 AI 信息聚合平台，<br/>
            目前仅支持电脑端和平板端访问，<br/>
            手机端正在适配中。
          </p>
          <div style={{ padding: '16px 20px', background: '#fff', border: `1px solid ${S.border}`, fontSize: 13, color: S.navy }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>访问地址</div>
            <div style={{ fontFamily: 'monospace', fontSize: 14, color: S.coral, wordBreak: 'break-all' }}>www.forgestudio.cn</div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
