'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isLogin) {
        await login(email, password);
        router.push('/');
      } else {
        if (!inviteCode.trim()) {
          setError('请输入邀请码');
          setLoading(false);
          return;
        }
        await register(email, password, displayName, inviteCode);
        router.push('/onboarding');
      }
    } catch (err: any) {
      setError(err.message || '操作失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 400 }}>
        {/* Logo */}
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

        {/* Card */}
        <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '32px 28px' }}>
          {/* Tab */}
          <div style={{ display: 'flex', marginBottom: 28, borderBottom: `1px solid ${S.border}` }}>
            {[
              { key: true, label: '登录' },
              { key: false, label: '注册' },
            ].map(t => (
              <button key={String(t.key)} onClick={() => { setIsLogin(t.key); setError(''); }}
                style={{
                  flex: 1, padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
                  fontFamily: S.sans, fontSize: 14, fontWeight: isLogin === t.key ? 700 : 400,
                  color: isLogin === t.key ? S.navy : S.gray,
                  borderBottom: isLogin === t.key ? `2px solid ${S.navy}` : '2px solid transparent',
                }}>
                {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit}>
            {/* Invite code - register only */}
            {!isLogin && (
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>邀请码</label>
                <input
                  type="text"
                  placeholder="输入邀请码"
                  value={inviteCode}
                  onChange={e => setInviteCode(e.target.value.toUpperCase())}
                  style={{
                    width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`,
                    fontSize: 15, fontFamily: 'monospace', letterSpacing: '0.15em', fontWeight: 700,
                    background: '#faf9f7', outline: 'none', color: S.navy, textAlign: 'center',
                    boxSizing: 'border-box',
                  }}
                  required
                  maxLength={12}
                />
                <p style={{ fontSize: 11, color: S.gray, margin: '6px 0 0', textAlign: 'center' }}>
                  需要邀请码才能注册，请向已有用户获取
                </p>
              </div>
            )}

            {/* Display name - register only */}
            {!isLogin && (
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>昵称</label>
                <input
                  type="text" placeholder="你的昵称" value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  style={{
                    width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`,
                    fontSize: 14, fontFamily: S.sans, background: '#fff', outline: 'none', color: S.navy,
                    boxSizing: 'border-box',
                  }}
                  required
                />
              </div>
            )}

            {/* Email */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>邮箱</label>
              <input
                type="email" placeholder="your@email.com" value={email}
                onChange={e => setEmail(e.target.value)}
                style={{
                  width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`,
                  fontSize: 14, fontFamily: S.sans, background: '#fff', outline: 'none', color: S.navy,
                  boxSizing: 'border-box',
                }}
                required
              />
            </div>

            {/* Password */}
            <div style={{ marginBottom: 24 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>密码</label>
              <input
                type="password" placeholder="至少 6 位" value={password}
                onChange={e => setPassword(e.target.value)}
                style={{
                  width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`,
                  fontSize: 14, fontFamily: S.sans, background: '#fff', outline: 'none', color: S.navy,
                  boxSizing: 'border-box',
                }}
                required
                minLength={6}
              />
            </div>

            {/* Error */}
            {error && (
              <div style={{ background: '#fef2ec', border: `1px solid ${S.coral}33`, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: S.coral, fontWeight: 600 }}>
                {error}
              </div>
            )}

            {/* Submit */}
            <button type="submit" disabled={loading}
              style={{
                width: '100%', padding: '12px', background: S.accent, color: '#fff', border: 'none',
                fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.6 : 1, letterSpacing: '0.05em', fontFamily: S.sans,
              }}>
              {loading ? '请稍候...' : isLogin ? '登录' : '注册'}
            </button>
          </form>
        </div>

        {/* Footer */}
        <p style={{ textAlign: 'center', fontSize: 11, color: S.gray, marginTop: 24 }}>
          © 2026 FORGE · AI 信息聚合与知识加工平台
        </p>
      </div>
    </div>
  );
}
