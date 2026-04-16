'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

const ROLES = [
  { value: 'ai_engineer', label: 'AI 工程师' },
  { value: 'developer', label: '开发者' },
  { value: 'product_manager', label: '产品经理' },
  { value: 'founder', label: '创始人' },
  { value: 'investor', label: '投资人' },
  { value: 'content_creator', label: '内容创作者' },
  { value: 'executive', label: '企业高管' },
  { value: 'student', label: '学生/研究者' },
];

const TAGS = [
  'LLM', 'NLP', 'CV', '多模态', '语音AI', 'AI Agent', 'RAG',
  '具身智能', 'AI安全', 'AI芯片', 'AI Infra', '开源模型',
  'AI编程', 'AI绘画', 'AI视频', '数字人', '企业AI',
  'AI医疗', 'AI教育', 'AI金融', 'AI电商', '融资',
  '政策法规', '独立开发', 'Prompt工程', 'AI变现', 'AI工作流',
];

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [invites, setInvites] = useState<any[]>([]);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name || '');
      setRole(user.role || '');
      setTags(user.interest_tags || []);
    }
    api.getMyInvites().then(setInvites).catch(() => {});
  }, [user]);

  const save = async () => {
    await api.updateMe({ display_name: displayName, role, interest_tags: tags });
    await refreshUser();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(''), 2000);
  };

  if (!user) {
    return (
      <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 14, color: S.gray, marginBottom: 16 }}>请先登录</p>
          <button onClick={() => router.push('/auth')} style={{ padding: '10px 24px', background: S.accent, color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            去登录
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans }}>
      {/* Header */}
      <header style={{ background: S.bg, borderBottom: `1px solid ${S.border}`, padding: '12px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => router.push('/')}>
          <svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
            <rect x="2" y="2" width="28" height="28" rx="2"/>
            <path d="M9 22V10h10M9 16h8" fill="none"/>
            <line x1="22" y1="10" x2="22" y2="22"/>
          </svg>
          <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 16, letterSpacing: 3, color: S.navy }}>FORGE</span>
        </div>
        <button onClick={() => router.push('/')} style={{ padding: '6px 16px', border: `1px solid ${S.border}`, background: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', color: S.navy }}>
          ← 返回首页
        </button>
      </header>

      <main style={{ maxWidth: 600, margin: '0 auto', padding: '40px 20px' }}>
        <h1 style={{ fontFamily: S.serif, fontSize: 28, fontWeight: 700, color: S.navy, margin: '0 0 32px' }}>个人设置</h1>

        {/* Basic Info */}
        <section style={{ background: S.card, border: `1px solid ${S.border}`, padding: '28px', marginBottom: 24 }}>
          <h2 style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: S.navy, margin: '0 0 20px' }}>基本信息</h2>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>昵称</label>
            <input value={displayName} onChange={e => setDisplayName(e.target.value)}
              style={{ width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`, fontSize: 14, background: '#fff', outline: 'none', color: S.navy, boxSizing: 'border-box' }} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.05em', display: 'block', marginBottom: 6 }}>邮箱</label>
            <input value={user.email} disabled
              style={{ width: '100%', padding: '10px 14px', border: `1px solid ${S.border}`, fontSize: 14, background: '#faf9f7', color: '#999', boxSizing: 'border-box' }} />
          </div>
        </section>

        {/* Role */}
        <section style={{ background: S.card, border: `1px solid ${S.border}`, padding: '28px', marginBottom: 24 }}>
          <h2 style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>角色</h2>
          <p style={{ fontSize: 12, color: S.gray, margin: '0 0 16px' }}>影响内容推荐的优先级</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8 }}>
            {ROLES.map(r => (
              <button key={r.value} onClick={() => setRole(r.value)}
                style={{
                  padding: '10px 8px', border: `1px solid ${role === r.value ? S.navy : S.border}`,
                  background: role === r.value ? S.accent : '#fff',
                  color: role === r.value ? '#fff' : S.navy,
                  fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: S.sans,
                }}>
                {r.label}
              </button>
            ))}
          </div>
        </section>

        {/* Tags */}
        <section style={{ background: S.card, border: `1px solid ${S.border}`, padding: '28px', marginBottom: 24 }}>
          <h2 style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>兴趣标签</h2>
          <p style={{ fontSize: 12, color: S.gray, margin: '0 0 16px' }}>已选 {tags.length} 个（至少 3 个）</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TAGS.map(t => (
              <button key={t} onClick={() => setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])}
                style={{
                  padding: '6px 12px', border: `1px solid ${tags.includes(t) ? S.coral : S.border}`,
                  background: tags.includes(t) ? S.coral : '#fff',
                  color: tags.includes(t) ? '#fff' : S.navy,
                  fontSize: 12, fontWeight: 600, cursor: 'pointer',
                }}>
                {t}
              </button>
            ))}
          </div>
        </section>

        {/* Save Button */}
        <button onClick={save}
          style={{
            width: '100%', padding: '14px', background: saved ? '#2d5a3d' : S.accent, color: '#fff',
            border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', marginBottom: 32,
            fontFamily: S.sans, letterSpacing: '0.05em',
          }}>
          {saved ? '已保存' : '保存设置'}
        </button>

        {/* Invite Codes */}
        {invites.length > 0 && (
          <section style={{ background: S.card, border: `1px solid ${S.border}`, padding: '28px', marginBottom: 24 }}>
            <h2 style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>我的邀请码</h2>
            <p style={{ fontSize: 12, color: S.gray, margin: '0 0 16px' }}>分享给朋友，每个邀请码仅限使用一次</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {invites.map((inv: any) => (
                <div key={inv.code} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '12px 16px', background: inv.used ? '#faf9f7' : '#fff',
                  border: `1px solid ${S.border}`,
                }}>
                  <span style={{
                    fontFamily: 'monospace', fontSize: 16, fontWeight: 700, letterSpacing: '0.15em',
                    color: inv.used ? '#ccc' : S.navy,
                    textDecoration: inv.used ? 'line-through' : 'none',
                  }}>
                    {inv.code}
                  </span>
                  {inv.used ? (
                    <span style={{ fontSize: 11, color: '#ccc', fontWeight: 600 }}>已使用</span>
                  ) : (
                    <button onClick={() => copyCode(inv.code)}
                      style={{
                        padding: '4px 12px', border: `1px solid ${copied === inv.code ? '#2d5a3d' : S.border}`,
                        background: copied === inv.code ? '#2d5a3d' : '#fff',
                        color: copied === inv.code ? '#fff' : S.navy,
                        fontSize: 11, fontWeight: 600, cursor: 'pointer',
                      }}>
                      {copied === inv.code ? '已复制' : '复制'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Logout */}
        <section style={{ background: S.card, border: `1px solid ${S.border}`, padding: '28px' }}>
          <h2 style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: S.navy, margin: '0 0 16px' }}>账号操作</h2>
          <button onClick={() => { logout(); router.push('/auth'); }}
            style={{
              padding: '10px 24px', border: `1px solid ${S.coral}`, background: '#fff',
              color: S.coral, fontSize: 13, fontWeight: 700, cursor: 'pointer',
            }}>
            退出登录
          </button>
        </section>
      </main>
    </div>
  );
}
