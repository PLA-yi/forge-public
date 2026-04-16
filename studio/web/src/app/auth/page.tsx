'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b', green: '#2d5a3d',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

const inputStyle = {
  width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`,
  fontSize: 14, fontFamily: S.sans, background: '#fff', outline: 'none', color: S.navy,
  boxSizing: 'border-box' as const,
};

const labelStyle = {
  fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block' as const, marginBottom: 6,
};

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const { login, register } = useAuth();
  const router = useRouter();

  const startCountdown = () => {
    setCountdown(60);
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSendCode = async () => {
    if (!email.trim()) { setError('请输入邮箱'); return; }
    setError('');
    setLoading(true);
    try {
      await api.sendCode({ email, purpose: mode === 'reset' ? 'reset' : 'register' });
      setCodeSent(true);
      startCountdown();
      setSuccess('验证码已发送到邮箱');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message || '发送失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        router.push('/');
      } else if (mode === 'register') {
        if (!emailCode.trim()) { setError('请输入邮箱验证码'); setLoading(false); return; }
        if (!inviteCode.trim()) { setError('请输入邀请码'); setLoading(false); return; }
        await register(email, password, displayName, inviteCode, emailCode);
        router.push('/onboarding');
      } else if (mode === 'reset') {
        if (!emailCode.trim()) { setError('请输入验证码'); setLoading(false); return; }
        await api.resetPassword({ email, email_code: emailCode, new_password: newPassword });
        setSuccess('密码已重置，请登录');
        setTimeout(() => { setMode('login'); setSuccess(''); }, 2000);
      }
    } catch (err: any) {
      setError(err.message || '操作失败');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (m: 'login' | 'register' | 'reset') => {
    setMode(m);
    setError('');
    setSuccess('');
    setCodeSent(false);
    setEmailCode('');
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
          {/* Tabs */}
          {mode !== 'reset' ? (
            <div style={{ display: 'flex', marginBottom: 28, borderBottom: `1px solid ${S.border}` }}>
              {[
                { key: 'login' as const, label: '登录' },
                { key: 'register' as const, label: '注册' },
              ].map(t => (
                <button key={t.key} onClick={() => switchMode(t.key)}
                  style={{
                    flex: 1, padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
                    fontFamily: S.sans, fontSize: 14, fontWeight: mode === t.key ? 700 : 400,
                    color: mode === t.key ? S.navy : S.gray,
                    borderBottom: mode === t.key ? `2px solid ${S.navy}` : '2px solid transparent',
                  }}>
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ marginBottom: 28 }}>
              <button onClick={() => switchMode('login')} style={{ background: 'none', border: 'none', fontSize: 13, color: S.gray, cursor: 'pointer', padding: 0 }}>
                ← 返回登录
              </button>
              <h3 style={{ fontFamily: S.serif, fontSize: 18, fontWeight: 700, color: S.navy, margin: '12px 0 0' }}>重置密码</h3>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Register: invite code */}
            {mode === 'register' && (
              <div style={{ marginBottom: 16 }}>
                <label style={labelStyle}>邀请码</label>
                <input type="text" placeholder="输入邀请码" value={inviteCode}
                  onChange={e => setInviteCode(e.target.value.toUpperCase())}
                  style={{ ...inputStyle, letterSpacing: '0.1em', fontWeight: 600 }}
                  required maxLength={12} />
                <p style={{ fontSize: 11, color: S.gray, margin: '6px 0 0' }}>需要邀请码才能注册，请向管理员获取</p>
              </div>
            )}

            {/* Register: display name */}
            {mode === 'register' && (
              <div style={{ marginBottom: 16 }}>
                <label style={labelStyle}>昵称</label>
                <input type="text" placeholder="你的昵称" value={displayName} onChange={e => setDisplayName(e.target.value)} style={inputStyle} required />
              </div>
            )}

            {/* Email */}
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>邮箱</label>
              <input type="email" placeholder="your@email.com" value={email} onChange={e => setEmail(e.target.value)} style={inputStyle} required />
            </div>

            {/* Email verification code (register & reset) */}
            {(mode === 'register' || mode === 'reset') && (
              <div style={{ marginBottom: 16 }}>
                <label style={labelStyle}>邮箱验证码</label>
                <div style={{ display: 'flex', gap: 0, border: `1px solid ${S.border}`, background: '#fff' }}>
                  <input type="text" placeholder="请输入验证码" value={emailCode}
                    onChange={e => setEmailCode(e.target.value.replace(/\D/g, ''))}
                    style={{
                      flex: 1, padding: '12px 14px', border: 'none', outline: 'none',
                      fontSize: 14, fontFamily: S.sans, color: S.navy, background: 'transparent',
                      letterSpacing: '0.1em',
                    }}
                    maxLength={6} required />
                  <button type="button" onClick={handleSendCode} disabled={countdown > 0 || loading}
                    style={{
                      padding: '0 20px', background: 'transparent', color: countdown > 0 ? S.gray : S.coral,
                      border: 'none', borderLeft: `1px solid ${S.border}`,
                      fontSize: 13, fontWeight: 600, cursor: countdown > 0 ? 'not-allowed' : 'pointer',
                      whiteSpace: 'nowrap',
                    }}>
                    {countdown > 0 ? `${countdown}s 后重发` : codeSent ? '重新发送' : '获取验证码'}
                  </button>
                </div>
              </div>
            )}

            {/* Password (login & register) */}
            {mode !== 'reset' && (
              <div style={{ marginBottom: 24 }}>
                <label style={labelStyle}>密码</label>
                <input type="password" placeholder="至少 6 位" value={password} onChange={e => setPassword(e.target.value)} style={inputStyle} required minLength={6} />
              </div>
            )}

            {/* New password (reset) */}
            {mode === 'reset' && (
              <div style={{ marginBottom: 24 }}>
                <label style={labelStyle}>新密码</label>
                <input type="password" placeholder="至少 6 位" value={newPassword} onChange={e => setNewPassword(e.target.value)} style={inputStyle} required minLength={6} />
              </div>
            )}

            {/* Success */}
            {success && (
              <div style={{ background: '#f0fdf4', border: `1px solid ${S.green}33`, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: S.green, fontWeight: 600 }}>
                {success}
              </div>
            )}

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
              {loading ? '请稍候...' : mode === 'login' ? '登录' : mode === 'register' ? '注册' : '重置密码'}
            </button>
          </form>

          {/* Forgot password link */}
          {mode === 'login' && (
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button onClick={() => switchMode('reset')} style={{ background: 'none', border: 'none', fontSize: 12, color: S.coral, cursor: 'pointer', textDecoration: 'underline' }}>
                忘记密码？
              </button>
            </div>
          )}
        </div>

        <p style={{ textAlign: 'center', fontSize: 11, color: S.gray, marginTop: 24 }}>
          © 2026 FORGE · AI 信息聚合与知识加工平台
        </p>
      </div>
    </div>
  );
}
