'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

const ROLES = [
  { value: 'ai_engineer', label: 'AI 工程师', desc: '关注论文、开源、教程' },
  { value: 'developer', label: '开发者', desc: '关注开源、API、工具' },
  { value: 'product_manager', label: '产品经理', desc: '关注产品、行业、测评' },
  { value: 'founder', label: '创始人', desc: '关注融资、报告、洞察' },
  { value: 'investor', label: '投资人', desc: '关注融资、市场、政策' },
  { value: 'content_creator', label: '内容创作者', desc: '关注测评、教程、发布' },
  { value: 'executive', label: '企业高管', desc: '关注行业、战略、趋势' },
  { value: 'student', label: '学生/研究者', desc: '关注论文、教程、开源' },
];

const TAGS = [
  'LLM', 'NLP', 'CV', '多模态', '语音AI', 'AI Agent', 'RAG',
  '具身智能', 'AI安全', 'AI芯片', 'AI Infra', '开源模型',
  'AI编程', 'AI绘画', 'AI视频', '数字人', '企业AI',
  'AI医疗', 'AI教育', 'AI金融', 'AI电商', '融资',
  '政策法规', '独立开发', 'Prompt工程', 'AI变现', 'AI工作流',
];

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [role, setRole] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  const toggleTag = (tag: string) => {
    setTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const finish = async () => {
    setSaving(true);
    try {
      await api.onboarding({ role, interest_tags: tags });
      router.push('/');
    } catch {
      setSaving(false);
    }
  };

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 520 }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
              <rect x="2" y="2" width="28" height="28" rx="2"/>
              <path d="M9 22V10h10M9 16h8" fill="none"/>
              <line x1="22" y1="10" x2="22" y2="22"/>
            </svg>
            <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 20, letterSpacing: 3, color: S.navy }}>FORGE</span>
          </div>
          <p style={{ fontSize: 13, color: S.gray, margin: 0 }}>设置你的偏好，获得个性化推荐</p>
        </div>

        {/* Progress */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
          {[1, 2].map(s => (
            <div key={s} style={{ flex: 1, height: 3, background: s <= step ? S.navy : S.border }} />
          ))}
        </div>

        {/* Card */}
        <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '32px 28px' }}>
          {step === 1 && (
            <>
              <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>选择你的角色</h2>
              <p style={{ fontSize: 12, color: S.gray, margin: '0 0 24px' }}>我们会根据角色优先推送相关内容</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {ROLES.map(r => (
                  <button key={r.value} onClick={() => setRole(r.value)}
                    style={{
                      padding: '14px 16px', border: `1px solid ${role === r.value ? S.navy : S.border}`,
                      background: role === r.value ? S.accent : '#fff', color: role === r.value ? '#fff' : S.navy,
                      cursor: 'pointer', textAlign: 'left', fontFamily: S.sans,
                    }}>
                    <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{r.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.7 }}>{r.desc}</div>
                  </button>
                ))}
              </div>
              <button onClick={() => role && setStep(2)} disabled={!role}
                style={{
                  width: '100%', marginTop: 24, padding: '12px', background: S.accent, color: '#fff',
                  border: 'none', fontSize: 14, fontWeight: 700, cursor: role ? 'pointer' : 'not-allowed',
                  opacity: role ? 1 : 0.3, fontFamily: S.sans,
                }}>
                下一步
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>选择兴趣标签</h2>
              <p style={{ fontSize: 12, color: S.gray, margin: '0 0 24px' }}>至少选择 3 个，用于个性化推荐</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {TAGS.map(t => (
                  <button key={t} onClick={() => toggleTag(t)}
                    style={{
                      padding: '7px 14px', border: `1px solid ${tags.includes(t) ? S.coral : S.border}`,
                      background: tags.includes(t) ? S.coral : '#fff',
                      color: tags.includes(t) ? '#fff' : S.navy,
                      fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: S.sans,
                    }}>
                    {t}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
                <button onClick={() => setStep(1)}
                  style={{
                    flex: 1, padding: '12px', border: `1px solid ${S.border}`, background: '#fff',
                    fontSize: 14, fontWeight: 600, cursor: 'pointer', color: S.navy, fontFamily: S.sans,
                  }}>
                  上一步
                </button>
                <button onClick={finish} disabled={tags.length < 3 || saving}
                  style={{
                    flex: 1, padding: '12px', background: S.accent, color: '#fff', border: 'none',
                    fontSize: 14, fontWeight: 700, cursor: tags.length >= 3 ? 'pointer' : 'not-allowed',
                    opacity: tags.length >= 3 ? 1 : 0.3, fontFamily: S.sans,
                  }}>
                  {saving ? '保存中...' : `完成 (${tags.length}/3)`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
