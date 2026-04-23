'use client';
import { useRouter } from 'next/navigation';
import AuthForm from '@/components/AuthForm';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

export default function AuthPage() {
  const router = useRouter();

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 400 }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
              <rect x="2" y="2" width="28" height="28" rx="2"/>
              <path d="M9 22V10h10M9 16h8" fill="none"/>
              <line x1="22" y1="10" x2="22" y2="22"/>
            </svg>
            <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 22, letterSpacing: 3, color: S.navy }}>FORGE</span>
          </div>
          <p style={{ fontSize: 13, color: S.gray, margin: 0 }}>AI 信息聚合与知识加工平台</p>
        </div>

        <AuthForm onSuccess={({ mode }) => router.push(mode === 'register' ? '/onboarding' : '/')} />

        <p style={{ textAlign: 'center', fontSize: 11, color: S.gray, marginTop: 24 }}>
          © 2026 FORGE · AI 信息聚合与知识加工平台
        </p>
      </div>
    </div>
  );
}
