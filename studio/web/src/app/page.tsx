'use client';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Article {
  id: string; title: string; url: string; source_id: string;
  category: string; tags: string[]; importance_score: number;
  content_signal?: number; published_at: string | null; author?: string; image_url?: string | null;
}
interface Stats { total: number; today: number; categories: Record<string, number>; }

const CAT: Record<string, string> = {
  paper:'论文', model_release:'模型发布', open_source:'开源项目', funding:'融资动态',
  product_launch:'产品发布', opinion:'观点洞察', industry_report:'行业报告', tutorial:'教程资源',
  policy:'政策法规', market_data:'市场数据', api_update:'API 更新', tool_review:'工具测评',
};
const CAT_EN: Record<string, string> = {
  paper:'论文', model_release:'模型发布', open_source:'开源项目', funding:'融资动态',
  product_launch:'产品发布', opinion:'观点洞察', industry_report:'行业报告',
  tutorial:'教程资源', policy:'政策法规', market_data:'市场数据',
  api_update:'API 更新', tool_review:'工具测评',
};

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  return Math.floor(diff / 86400) + '天前';
}

function dateRange(tab: string): { since: string; until?: string } {
  const today = new Date(); today.setHours(0,0,0,0);
  // 本地时区日期格式化，避免 toISOString() 在 UTC+N 时区把日期退一天
  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  if (tab === 'daily') {
    return { since: fmt(today) };
  }
  if (tab === 'weekly') {
    // This calendar week BEFORE today (Mon..today, exclusive of today)
    const day = today.getDay();
    const daysFromMon = day === 0 ? 6 : day - 1;
    const thisMon = new Date(today); thisMon.setDate(today.getDate() - daysFromMon);
    return { since: fmt(thisMon), until: fmt(today) };
  }
  // Monthly: 1st of this month to start of THIS week (excludes this week)
  const thisMonth1 = new Date(today.getFullYear(), today.getMonth(), 1);
  const day2 = today.getDay();
  const daysFromMon2 = day2 === 0 ? 6 : day2 - 1;
  const thisMon2 = new Date(today); thisMon2.setDate(today.getDate() - daysFromMon2);
  return { since: fmt(thisMonth1), until: fmt(thisMon2) };
}
function sinceDate(tab: string): string {
  return dateRange(tab).since;
}

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b', green: '#2d5a3d',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

export default function Page() {
  const { user } = useAuth();
  const router = useRouter();
  const [articles, setArticles] = useState<Article[]>([]);
  const [stats, setStats] = useState<Stats|null>(null);
  const [insight, setInsight] = useState('');
  const [insightRecommended, setInsightRecommended] = useState<any[]>([]);
  const [periodInsight, setPeriodInsight] = useState('');
  const [periodChanges, setPeriodChanges] = useState<any>(null);
  const [tab, setTab] = useState<'daily'|'weekly'|'monthly'>('daily');
  const [sideTab, setSideTabState] = useState('aggregation');
  const [sideTabReady, setSideTabReady] = useState(false);
  const setSideTab = (v: string) => { setSideTabState(v); if (typeof window !== 'undefined') localStorage.setItem('forge_side_tab', v); };
  const [catFilter, setCatFilter] = useState<string|null>(null);
  const [search, setSearch] = useState('');
  const [articleCount, setArticleCount] = useState(0);
  const [allArticles, setAllArticles] = useState<Article[]>([]);
  const [hoveredArticle, setHoveredArticle] = useState<Article|null>(null);
  const [articleDetail, setArticleDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [briefing, setBriefing] = useState<any>(null);
  const [briefingLoading, setBriefingLoading] = useState(true);
  const [keywordArticles, setKeywordArticles] = useState<{keyword:string, items:Article[]}|null>(null);
  const [summaryText, setSummaryText] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [translatedText, setTranslatedText] = useState('');
  const [translateLoading, setTranslateLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Gate: require login for interactive actions
  const requireAuth = (action: () => void) => {
    if (user) { action(); return; }
    setShowAuthModal(true);
  };

  // Track article view — fire and forget
  const trackView = (articleId: string) => {
    try { api.recordAction(articleId, 'view'); } catch {}
  };

  // Restore sideTab from localStorage on mount BEFORE any UI renders
  useEffect(() => {
    try {
      const saved = localStorage.getItem('forge_side_tab');
      if (saved && saved !== sideTab) setSideTabState(saved);
    } catch {}
    setSideTabReady(true);
  }, []);
  const [phaseIdx, setPhaseIdx] = useState(4);
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroFade, setHeroFade] = useState(true);

  const PHASES = [
    { label: '规则系统', pct: 8, title: '规则与专家系统时代', desc: '基于人工编写的 if-else 规则和知识库，AI 只能处理预定义场景。代表：MYCIN 医疗诊断系统、国际象棋程序。', keywords: '专家系统 · 知识库 · 符号推理 · 决策树' },
    { label: '机器学习', pct: 24, title: '统计机器学习时代', desc: '从数据中自动学习模式，无需显式编程。SVM、随机森林、推荐系统开始大规模商用。', keywords: '监督学习 · 特征工程 · SVM · 随机森林' },
    { label: '深度学习', pct: 40, title: '深度学习革命', desc: 'CNN/RNN 突破图像和语音识别瓶颈，GPU 算力驱动模型规模跃升。AlphaGo 击败人类棋手。', keywords: 'CNN · RNN · GPU · AlphaGo · ImageNet' },
    { label: '基础大模型', pct: 56, title: '基础大模型涌现', desc: 'Transformer 架构统一 NLP/CV，GPT/BERT 开启预训练+微调范式，涌现出通用语言理解能力。', keywords: 'Transformer · GPT · BERT · 预训练 · 涌现' },
    { label: '智能体 AI', pct: 72, title: '智能体 AI 与基础大模型时代', desc: 'AI 正从单一模型推理走向多智能体协作，具身智能开始落地。基础模型能力持续突破，开源与闭源路线分化加剧。端侧推理与云端协同成为新战场。', keywords: '多智能体 · 具身智能 · 开闭源分化 · 端云协同' },
    { label: '通用智能', pct: 92, title: '通用人工智能（AGI）', desc: '尚未到达。目标：AI 具备跨领域的通用推理、自主学习和创造能力，达到或超越人类认知水平。', keywords: '跨领域推理 · 自主学习 · 意识 · 对齐问题' },
  ];
  const currentPhase = PHASES[phaseIdx];

  // Load all data (unfiltered) for heat/keywords/topstory
  const loadAll = async () => {
    try {
      // Fetch daily briefing for right panel
      api.getDailyBriefing().then(d => { setBriefing(d); setBriefingLoading(false); }).catch(() => setBriefingLoading(false));
      if (tab !== 'daily') {
        api.getPeriodInsight(tab).then((d: any) => setPeriodInsight(d.insight || '')).catch(() => {});
        api.getPeriodChanges(tab).then((d: any) => setPeriodChanges(d)).catch(() => {});
      } else { setPeriodInsight(''); setPeriodChanges(null); }
      const [allData, statsData, insightData] = await Promise.all([
        api.getFeed({ limit: '500', page: '1', ...dateRange(tab) } as any),
        api.getStats(),
        api.getDailyInsight().catch(() => ({ insight: '', article_count: 0 })),
      ]);
      setAllArticles(allData.items || []);
      setStats(statsData);
      setInsight(insightData.insight || ''); setInsightRecommended(insightData.recommended || []);
    } catch {}
  };
  // Load filtered data for article grid
  const loadFiltered = async () => {
    try {
      const feedData = await api.getFeed({ limit: '500', page: '1', ...dateRange(tab), ...(catFilter ? { category: catFilter } : {}) } as any);
      setArticles(feedData.items || []);
      setArticleCount(feedData.total || 0);
    } catch {}
  };

  useEffect(() => { loadAll(); const t = setInterval(loadAll, 60000); return () => clearInterval(t); }, [tab]);
  useEffect(() => { loadFiltered(); }, [tab, catFilter]);

  // Dedup: keep only the first article per similar title (remove number/size variants)
  const dedup = (articles: Article[], max: number) => {
    const seen: string[] = [];
    const result: Article[] = [];
    for (const a of articles) {
      // Normalize: remove numbers, sizes (8B/4B), punctuation, whitespace
      const norm = a.title.replace(/[\d.]+[BKMGT]?/gi, '').replace(/[^\u4e00-\u9fff\w]/g, '').toLowerCase().slice(0, 20);
      if (seen.some(s => s === norm || (norm.length > 6 && s.startsWith(norm.slice(0, 10))))) continue;
      seen.push(norm);
      result.push(a);
      if (result.length >= max) break;
    }
    return result;
  };

  // These use allArticles (unfiltered) - stable regardless of category filter
  const topStories = useMemo(() => dedup([...allArticles].filter(a => a.importance_score >= 0.5), 8), [allArticles]);
  const hero = topStories[heroIdx % Math.max(topStories.length, 1)] || allArticles[0];
  const topHeat = useMemo(() => dedup([...allArticles].sort((a,b) => b.importance_score - a.importance_score), 5), [allArticles]);
  const topKeywords = useMemo(() => {
    const kw: Record<string, number> = {};
    allArticles.forEach(a => a.tags?.forEach(t => { kw[t] = (kw[t] || 0) + 1; }));
    return Object.entries(kw).sort((a,b) => b[1] - a[1]).slice(0, 20);
  }, [allArticles]);
  // These use articles (filtered by category)
  const gridArticles = useMemo(() => {
    // Dedup by exact title
    const seen = new Set<string>();
    let list = articles.filter(a => {
      const t = a.title.trim();
      if (seen.has(t)) return false;
      seen.add(t);
      return true;
    });
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(a =>
        a.title.toLowerCase().includes(q) ||
        (a.tags && a.tags.some(t => t.toLowerCase().includes(q))) ||
        (a.source_id && a.source_id.toLowerCase().includes(q))
      );
    }
    return list;  // no cap; show all fetched articles
  }, [articles, search]);
  const cats = useMemo(() => stats ? Object.entries(stats.categories).sort((a,b) => b[1] - a[1]) : [], [stats]);

  // Avoid flash of wrong tab on mount
  if (!sideTabReady) {
    return <div style={{ background: S.bg, minHeight: '100vh' }} />;
  }

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, color: S.navy, display: 'flex' }}>
      {/* ===== LEFT NAV (Column 1) ===== */}
      <aside style={{ width: 170, minHeight: '100vh', borderRight: `1px solid ${S.border}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flexShrink: 0 }}>
        {/* Logo */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: `1px solid ${S.border}` }}>
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
              <rect x="2" y="2" width="28" height="28" rx="2"/>
              <path d="M9 22V10h10M9 16h8" fill="none"/>
              <line x1="22" y1="10" x2="22" y2="22"/>
            </svg>
            <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 17, letterSpacing: 3 }}>FORGE</span>
          </div>
          {/* Nav items */}
          <div style={{ paddingTop: 8 }}>
            {[
              { key: 'aggregation', label: '信息聚合', needAuth: false },
              { key: 'processing', label: '信息处理', needAuth: true },
              { key: 'knowledge', label: '知识库', needAuth: true },
              { key: 'api', label: '各类接口', needAuth: true },
            ].map(item => (
              <button key={item.key} onClick={() => item.needAuth ? requireAuth(() => setSideTab(item.key as any)) : setSideTab(item.key as any)} style={{
                display: 'block', width: '100%', padding: '11px 20px',
                background: sideTab === item.key ? '#f0eeea' : 'transparent',
                color: S.navy,
                border: 'none', borderLeft: sideTab === item.key ? `3px solid ${S.navy}` : '3px solid transparent',
                cursor: 'pointer', fontSize: 15, fontWeight: sideTab === item.key ? 800 : 400,
                fontFamily: S.sans, textAlign: 'left', letterSpacing: '0.03em',
              }}>
                {item.label}
              </button>
            ))}
          </div>
        </div>{/* end top section */}

      </aside>

      {/* ===== RIGHT SECTION (Column 2+3): Header + Content ===== */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
        {/* Header - only show for aggregation */}
        {sideTab === 'aggregation' && (
          <header style={{ background: S.bg, borderBottom: `1px solid ${S.border}`, display: 'flex', alignItems: 'center', padding: '10px 32px', height: 52, flexShrink: 0 }}>
            <nav style={{ display: 'flex', gap: 28, flex: 1 }}>
              {(['daily','weekly','monthly'] as const).map(t => (
                <button key={t} onClick={() => setTab(t)} style={{
                  background: 'none', border: 'none', cursor: 'pointer', fontFamily: S.sans,
                  fontSize: 14, fontWeight: tab === t ? 600 : 400, color: S.navy, padding: '4px 0',
                  borderBottom: tab === t ? '2px solid #1a2332' : '2px solid transparent',
                }}>{t === 'daily' ? '今日' : t === 'weekly' ? '本周' : '本月'}</button>
              ))}
            </nav>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {user ? (
                <button onClick={() => router.push('/settings')} style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px',
                  background: 'transparent', border: `1px solid ${S.border}`, cursor: 'pointer',
                  fontSize: 13, fontWeight: 600, color: S.navy, fontFamily: S.sans,
                }}>
                  <div style={{ width: 24, height: 24, background: S.accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>
                    {(user.display_name || 'U')[0].toUpperCase()}
                  </div>
                  {user.display_name}
                </button>
              ) : (
                <button onClick={() => router.push('/auth')} style={{
                  padding: '8px 20px', background: S.accent, color: '#fff', border: 'none',
                  fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: S.sans,
                }}>
                  登录 / 注册
                </button>
              )}
            </div>
          </header>
        )}

        {/* Content area - fills remaining height */}
        {sideTab === 'processing' ? (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <iframe src="/workspace?from=aggregation" style={{ width: '100%', height: '100%', border: 'none', display: 'block' }} key={sideTab === 'processing' ? 'open' : 'closed'} />
          </div>
        ) : sideTab === 'knowledge' ? (
          <div style={{ flex: 1, padding: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: S.gray }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>📚</div>
              <div style={{ fontFamily: S.serif, fontSize: 24, fontWeight: 700, color: S.navy, marginBottom: 8 }}>知识库</div>
              <div style={{ fontSize: 14 }}>管理和检索您的 AI 知识资产，即将上线</div>
            </div>
          </div>
        ) : sideTab === 'api' ? (
          <div style={{ flex: 1, padding: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: S.gray }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>🔌</div>
              <div style={{ fontFamily: S.serif, fontSize: 24, fontWeight: 700, color: S.navy, marginBottom: 8 }}>各类接口</div>
              <div style={{ fontSize: 14 }}>API 管理与数据对接配置，即将上线</div>
            </div>
          </div>
        ) : (
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <main style={{ flex: 1, padding: '32px 40px', overflow: 'auto' }}>

          {/* spacer */}
          <div style={{ marginBottom: 8 }} />

          {/* ===== AI Development Pulse ===== */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 28, marginBottom: 48, alignItems: 'stretch' }}>
            {/* LEFT COLUMN - single flex column */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>

              {/* Tab-specific hero section */}
              {tab === 'daily' ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <span style={{ fontFamily: S.serif, fontSize: 24, fontWeight: 700, color: S.navy }}>AI 发展历程</span>
                    <span style={{ fontSize: 10, color: S.gray }}>更新于 {new Date().toLocaleDateString('zh-CN')}</span>
                  </div>
                  <div style={{ position: 'relative', marginBottom: 12, marginTop: 8, cursor: 'pointer' }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = ((e.clientX - rect.left) / rect.width) * 100;
                      const closest = PHASES.reduce((prev, curr, idx) => Math.abs(curr.pct - pct) < Math.abs(PHASES[prev].pct - pct) ? idx : prev, 0);
                      setPhaseIdx(closest);
                    }}>
                    <div style={{ height: 10, background: S.border, position: 'relative' }}>
                      <div style={{ height: '100%', width: `${currentPhase.pct}%`, background: `linear-gradient(90deg, ${S.navy} 0%, ${S.coral} 100%)`, transition: 'width 0.3s' }}/>
                      <div style={{ position: 'absolute', top: -6, left: `${currentPhase.pct}%`, width: 22, height: 22, background: S.coral, borderRadius: 5, border: '3px solid #fff', boxShadow: '0 0 0 1.5px ' + S.coral, transform: 'translateX(-50%)', transition: 'left 0.3s', cursor: 'grab' }}/>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, letterSpacing: '0.05em', fontWeight: 600, marginBottom: 24 }}>
                    {PHASES.map((p, i) => (
                      <span key={p.label} onClick={() => setPhaseIdx(i)} style={{ cursor: 'pointer', transition: 'color 0.2s', color: i === phaseIdx ? S.coral : i < phaseIdx ? S.navy : '#ccc', fontWeight: i === phaseIdx ? 800 : 600 }}>{p.label}</span>
                    ))}
                  </div>
                  <div style={{ background: S.accent, borderRadius: 2, padding: '24px 28px', marginBottom: 24, color: '#fff', transition: 'all 0.3s' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                      <span style={{ background: phaseIdx === 4 ? S.coral : '#4a5568', color: '#fff', padding: '4px 12px', borderRadius: 2, fontSize: 10, fontWeight: 700, letterSpacing: '0.1em' }}>{phaseIdx === 4 ? '当前阶段' : phaseIdx < 4 ? '已过去' : '未来'}</span>
                      <span style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700 }}>{currentPhase.title}</span>
                    </div>
                    <p style={{ fontSize: 14, opacity: 0.85, lineHeight: 1.7, margin: '0 0 16px' }}>{currentPhase.desc}</p>
                    <div style={{ fontSize: 12, opacity: 0.6 }}>关键词: {currentPhase.keywords}</div>
                  </div>
                </>
              ) : (
                <>
                  {/* Weekly/Monthly retrospective hero */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <span style={{ fontFamily: S.serif, fontSize: 24, fontWeight: 700, color: S.navy }}>
                      {tab === 'weekly' ? '本周回顾' : '本月盘点'}
                    </span>
                    <span style={{ fontSize: 10, color: S.gray }}>
                      {dateRange(tab).since} — {dateRange(tab).until || (() => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })()}
                    </span>
                  </div>
                  {/* Period changes - AI weekly/monthly changes */}
                  <div style={{ background: S.accent, borderRadius: 2, padding: '28px 32px', marginBottom: 24, color: '#fff' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                      <span style={{ background: S.coral, color: '#fff', padding: '4px 12px', borderRadius: 2, fontSize: 10, fontWeight: 700, letterSpacing: '0.1em' }}>
                        {tab === 'weekly' ? '过去 7 天' : '过去 30 天'}
                      </span>
                      <span style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700 }}>
                        {tab === 'weekly' ? 'AI 领域周变化' : 'AI 领域月变化'}
                      </span>
                    </div>
                    {periodChanges?.headline && (
                      <p style={{ fontFamily: S.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 1.6, margin: '0 0 20px', opacity: 0.95, paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                        &ldquo;{periodChanges.headline}&rdquo;
                      </p>
                    )}
                    {periodChanges?.changes?.length > 0 ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                        {periodChanges.changes.map((ch: any, i: number) => (
                          <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                            <span style={{ fontFamily: S.serif, fontSize: 22, fontWeight: 700, color: S.coral, lineHeight: 1, minWidth: 30 }}>{String(i + 1).padStart(2, '0')}</span>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 0, color: '#fff' }}>{ch.title}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, opacity: 0.6, fontStyle: 'italic' }}>正在生成{tab === 'weekly' ? '本周' : '本月'}变化总结...</div>
                    )}
                  </div>
                </>
              )}

              {/* {tab === "daily" ? "AI 今日关键词" : tab === "weekly" ? "本周热词" : "本月热词"} */}
              <div style={{ marginBottom: 28 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: S.gray }}>{tab === "daily" ? "AI 今日关键词" : tab === "weekly" ? "本周热词" : "本月热词"}</span>
                  <span style={{ fontSize: 10, color: S.gray }}>({stats?.today || 0} articles)</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {topKeywords.map(([kw, cnt], i) => {
                    const maxCnt = topKeywords[0]?.[1] || 1;
                    const intensity = Math.max(0.15, (cnt as number) / (maxCnt as number));
                    return (
                      <div key={kw} onClick={() => {
                        setHoveredArticle(null);
                        const matched = allArticles.filter(a => a.tags?.includes(kw as string)).sort((a,b) => b.importance_score - a.importance_score);
                        setKeywordArticles({ keyword: kw as string, items: matched });
                      }} style={{
                        padding: '6px 12px', borderRadius: 2, cursor: 'pointer',
                        background: i < 3 ? S.coral : `rgba(26,35,50,${intensity})`,
                        color: i < 3 || intensity > 0.4 ? '#fff' : S.navy,
                        fontSize: 12, fontWeight: 600, letterSpacing: '0.02em',
                        transition: 'all 0.15s',
                      }}>
                        {kw} {cnt as number}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* TOP STORY */}
              {hero && (
                <div style={{ borderTop: `1px solid ${S.border}`, paddingTop: 28 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                    <span style={{ fontSize: 11, letterSpacing: '0.12em', fontWeight: 700, color: S.gray }}>TOP STORY</span>
                    <span style={{ background: S.accent, color: '#fff', padding: '2px 8px', borderRadius: 2, fontSize: 9, fontWeight: 700 }}>{CAT_EN[hero.category] || hero.category}</span>
                    <span style={{ fontSize: 11, color: S.gray }}>{timeAgo(hero.published_at)}</span>
                    <span style={{ fontSize: 10, color: S.gray, marginLeft: 'auto' }}>{hero.source_id.replace(/^[GC]-/, '').replace(/-/g, ' ')}</span>
                  </div>
                  <h2 style={{ fontFamily: S.serif, fontSize: 32, fontWeight: 700, lineHeight: 1.2, margin: '0 0 20px', minHeight: '2.4em', display: 'flex', alignItems: 'center' }}>{hero.title}</h2>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
                    {hero.tags?.slice(0, 5).map(tag => (
                      <span key={tag} style={{ fontSize: 13, color: S.coral, border: `1px solid ${S.coral}33`, padding: '4px 12px', borderRadius: 2 }}>{tag}</span>
                    ))}
                    <span style={{ fontSize: 13, color: S.gray, marginLeft: 8 }}>Heat: {(hero.importance_score * 10).toFixed(1)}/10</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button onClick={() => { setHoveredArticle(hero); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); api.getArticle(hero.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(hero.id); }).catch(() => setDetailLoading(false)); }} style={{ padding: '10px 24px', background: S.accent, color: '#fff', borderRadius: 2, fontSize: 14, fontWeight: 700, cursor: 'pointer', border: 'none' }}>阅读</button>
                    <button onClick={() => requireAuth(() => { setHoveredArticle(hero); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(true); api.getArticle(hero.id).then(d => { setArticleDetail({...d, _showSummary: true}); setDetailLoading(false); const txt = d.content || hero.title || ''; const apiBase = (typeof window !== 'undefined' && window.location.origin) || ''; window.fetch(apiBase + '/api/v1/generate/article', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ model: 'gemini-3.1-flash-lite-preview', prompt: '\u8bf7\u7528\u4e2d\u6587\u7528 3-5 \u53e5\u8bdd\u6458\u8981\u4ee5\u4e0b\u5185\u5bb9\u7684\u6838\u5fc3\u8981\u70b9\uff0c\u7b80\u6d01\u4e13\u4e1a\uff1a\n\n' + txt.slice(0, 4000) }) }).then(r => r.body!.getReader()).then(async reader => { let result = ''; const decoder = new TextDecoder(); while (true) { const { done, value } = await reader.read(); if (done) break; const chunk = decoder.decode(value); for (const line of chunk.split('\n')) { if (line.startsWith('data: ')) { try { const dd = JSON.parse(line.slice(6)); if (dd.text) { result += dd.text; setSummaryText(result); } } catch {} } } } setSummaryLoading(false); }).catch(() => setSummaryLoading(false)); }).catch(() => setDetailLoading(false)); })} style={{ padding: '10px 18px', border: `1.5px solid ${S.navy}`, borderRadius: 2, fontSize: 14, fontWeight: 600, cursor: 'pointer', color: S.navy, background: 'transparent' }}>内容摘要</button>
                    <button onClick={() => requireAuth(() => {})} style={{ padding: '10px 18px', border: `1.5px solid ${S.border}`, borderRadius: 2, fontSize: 14, fontWeight: 600, cursor: 'pointer', color: S.gray, background: 'transparent' }}>☆ 收藏</button>
                  </div>
                </div>
              )}

              {/* Pager - pushed to bottom via marginTop auto */}
              <div style={{ marginTop: 'auto', paddingTop: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button onClick={() => setHeroIdx(prev => (prev - 1 + topStories.length) % topStories.length)} style={{ width: 28, height: 28, borderRadius: 4, border: `1px solid ${S.border}`, background: 'transparent', cursor: 'pointer', fontSize: 14, color: S.navy, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>&#8249;</button>
                  <span style={{ fontSize: 11, color: S.gray }}>{heroIdx + 1} / {topStories.length}</span>
                  <button onClick={() => setHeroIdx(prev => (prev + 1) % topStories.length)} style={{ width: 28, height: 28, borderRadius: 4, border: `1px solid ${S.border}`, background: 'transparent', cursor: 'pointer', fontSize: 14, color: S.navy, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>&#8250;</button>
                </div>
              </div>
            </div>

            {/* Right Column: Heat Score + Insight - sticky */}
            <div style={{ display: 'flex', flexDirection: "column", gap: 20, height: "100%" }}>
              {/* 热度排行 */}
              <div style={{ background: S.card, border: `1px solid ${S.border}`, borderRadius: 4, padding: 20 }}>
                <h3 style={{ fontFamily: S.serif, fontStyle: 'italic', fontSize: 16, margin: '0 0 16px', fontWeight: 600 }}>热度排行</h3>
                {topHeat.map((a, i) => (
                  <a key={a.id} href={a.url} onClick={(e) => { e.preventDefault(); setHoveredArticle(a); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); setTranslatedText(''); setTranslateLoading(false); api.getArticle(a.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(a.id); }).catch(() => setDetailLoading(false)); }} style={{ display: 'flex', gap: 10, marginBottom: 14, textDecoration: 'none', color: S.navy, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <span style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, color: S.coral, lineHeight: 1, minWidth: 24 }}>
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, marginBottom: 2 }}>{a.title.length > 50 ? a.title.slice(0, 50) + '...' : a.title}</div>
                      <div style={{ fontSize: 11, color: S.gray }}>热度: {(a.importance_score * 10).toFixed(1)}/10</div>
                    </div>
                  </a>
                ))}
              </div>

              {/* AI 每日洞察 */}
              {insight && tab === 'daily' && (
                <div style={{ background: S.coral, borderRadius: 4, padding: 20, color: '#fff', display: 'flex', flexDirection: "column", flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span style={{ fontSize: 14 }}>✦</span>
                    <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em' }}>AI 每日洞察</span>
                  </div>
                  <p style={{ fontFamily: S.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 1.6, margin: '0 0 14px', opacity: 0.95 }}>
                    &ldquo;{insight}&rdquo;
                  </p>
                  {(() => {
                    const heatIds = new Set(topHeat.map(h => h.id));
                    const pick = insightRecommended.find((r: any) => !heatIds.has(r.id)) || insightRecommended[0];
                    if (!pick) return null;
                    return (
                      <div style={{ borderTop: '1px solid rgba(255,255,255,0.25)', paddingTop: 14, marginTop: 16 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', marginBottom: 10, opacity: 0.85 }}>推荐内容</div>
                        <div onClick={() => { const fakeArticle = { id: pick.id, title: pick.title, url: '', source_id: pick.source_id, category: pick.category, tags: [], importance_score: pick.importance_score, published_at: null }; setHoveredArticle(fakeArticle as any); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); api.getArticle(pick.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(pick.id); }).catch(() => setDetailLoading(false)); }}
                          style={{ cursor: 'pointer' }}>
                          <div style={{ fontFamily: S.serif, fontSize: 13, fontWeight: 700, lineHeight: 1.4, marginBottom: 6, color: '#fff' }}>{pick.title}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, opacity: 0.8 }}>
                            <span>{pick.category_label}</span>
                            <span>·</span>
                            <span>重要度 {(pick.importance_score * 10).toFixed(1)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.2)' }}>
                    <span style={{ fontSize: 10, opacity: 0.75 }}>基于 {stats?.today || 0} 篇文章分析</span>
                  </div>
                </div>
              )}
              {/* Weekly/Monthly summary card */}
              {tab !== 'daily' && articles.length > 0 && (
                <div style={{ background: S.coral, borderRadius: 4, padding: 20, color: '#fff', display: 'flex', flexDirection: "column", flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span style={{ fontSize: 14 }}>✦</span>
                    <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em' }}>{tab === 'weekly' ? '本周亮点' : '本月亮点'}</span>
                  </div>
                  <p style={{ fontFamily: S.serif, fontStyle: 'italic', fontSize: 15, lineHeight: 1.6, margin: '0 0 14px', opacity: 0.95 }}>
                    &ldquo;{periodInsight || (tab === 'weekly' ? '正在生成本周洞察...' : '正在生成本月洞察...')}&rdquo;
                  </p>
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.25)', paddingTop: 14, marginTop: 16 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', marginBottom: 10, opacity: 0.85 }}>推荐内容</div>
                    {(() => {
                      const heatIds = new Set(topHeat.map(h => h.id));
                      const pick = articles.find(a => !heatIds.has(a.id)) || articles[0];
                      if (!pick) return null;
                      return (
                        <div onClick={() => { setHoveredArticle(pick); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); api.getArticle(pick.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(pick.id); }).catch(() => setDetailLoading(false)); }}
                          style={{ cursor: 'pointer' }}>
                          <div style={{ fontFamily: S.serif, fontSize: 13, fontWeight: 700, lineHeight: 1.4, marginBottom: 6, color: '#fff' }}>{pick.title}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, opacity: 0.8 }}>
                            <span>{CAT[pick.category] || pick.category}</span>
                            <span>·</span>
                            <span>重要度 {(pick.importance_score * 10).toFixed(1)}</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.2)' }}>
                    <span style={{ fontSize: 10, opacity: 0.75 }}>统计基于 {articles.length} 篇文章</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ===== 分类浏览 ===== */}
          <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 16 }}>
            <h2 style={{ fontFamily: S.serif, fontSize: 24, fontWeight: 700, margin: 0 }}>分类浏览</h2>
            <button onClick={() => setCatFilter(null)} style={{
              padding: '6px 18px', borderRadius: 4, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: '1px solid',
              background: !catFilter ? S.green : 'transparent', color: !catFilter ? '#fff' : S.navy,
              borderColor: !catFilter ? S.green : S.border,
            }}>全部</button>
            {cats.slice(0, 6).map(([key]) => (
              <button key={key} onClick={() => setCatFilter(catFilter === key ? null : key)} style={{
                padding: '6px 18px', borderRadius: 4, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: '1px solid',
                background: catFilter === key ? S.green : 'transparent', color: catFilter === key ? '#fff' : S.navy,
                borderColor: catFilter === key ? S.green : S.border,
              }}>{CAT[key] || key}</button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
            <div style={{ fontSize: 12, color: S.gray }}>
              {search.trim() ? gridArticles.length : articleCount} 篇文章 &middot; {tab === 'daily' ? '今日' : tab === 'weekly' ? '本周' : '本月'}
            </div>
            <div style={{ position: 'relative', marginLeft: 'auto' }}>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索文章..." style={{
                padding: '7px 34px 7px 34px', border: `1px solid ${S.border}`, borderRadius: 2, fontSize: 13,
                background: '#fff', width: 220, outline: 'none', fontFamily: S.sans, color: S.navy,
              }}/>
              {search && (
                <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: S.gray, padding: 0, width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
              )}
              <svg style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2.5"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/></svg>
            </div>
          </div>

          {/* Article Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 60 }}>
            {gridArticles.map((a, i) => (
                <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"
                  onClick={(e) => { e.preventDefault(); setHoveredArticle(a); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); setTranslatedText(''); setTranslateLoading(false);
                    api.getArticle(a.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(a.id); }).catch(() => setDetailLoading(false));
                  }}
                  style={{
                  background: S.card, border: `1px solid ${S.border}`,
                  borderRadius: 4, padding: '20px', overflow: 'hidden',
                  textDecoration: 'none', color: S.navy,
                  display: 'flex', flexDirection: 'column',
                  transition: 'box-shadow 0.15s', cursor: 'pointer',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 10, letterSpacing: '0.08em', color: S.coral, fontWeight: 700 }}>
                      {CAT[a.category] || a.category}
                    </span>
                    <span style={{ fontSize: 10, color: S.gray }}>
                      {a.source_id.replace(/^[GC]-/, '').replace(/-/g, ' ')}
                    </span>
                  </div>
                  <div style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, lineHeight: 1.35, marginBottom: 10, flex: 1 }}>
                    {a.title.length > 60 ? a.title.slice(0, 60) + '...' : a.title}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 12 }}>
                    {a.tags?.slice(0, 3).map(tag => (
                      <span key={tag} style={{ fontSize: 10, color: S.gray, border: `1px solid ${S.border}`, padding: '2px 8px', borderRadius: 2 }}>{tag}</span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 10, borderTop: `1px solid ${S.border}` }}>
                    <span style={{ fontSize: 10, color: S.gray }}>{timeAgo(a.published_at)}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: S.gray }}>
                      <span style={{ display: 'inline-block', width: 30, height: 3, background: S.border, borderRadius: 2, overflow: 'hidden' }}>
                        <span style={{ display: 'block', height: '100%', width: `${a.importance_score * 100}%`, background: a.importance_score >= 0.7 ? S.coral : S.navy, borderRadius: 2 }} />
                      </span>
                      {(a.importance_score * 10).toFixed(1)}
                    </span>
                  </div>
                </a>
            ))}
          </div>

          {/* ===== FOOTER ===== */}
          <footer style={{ borderTop: `1px solid ${S.border}`, padding: '40px 0 24px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 1fr', gap: 32, marginBottom: 32 }}>
              <div>
                <h3 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, marginBottom: 8 }}>FORGE 智能情报</h3>
                <p style={{ fontSize: 12, color: S.gray, lineHeight: 1.6 }}>
                  利用前沿 AI 技术，从全球信息流中提炼出权威、可读的智能时代编年史。
                </p>
                <div style={{ marginTop: 12, fontSize: 12 }}>
                  <span>已验证数据源: <b>{stats?.total || 0}</b></span>
                  <span style={{ marginLeft: 16, color: S.coral, fontWeight: 700 }}>活跃采集器: 37</span>
                </div>
              </div>
              {[
                { title: '情报中心', items: ['每日速递', '全球热力图', '采集日志'] },
                { title: '编辑精选', items: ['深度长文', '行业访谈', '伦理审计'] },
                { title: '支持', items: ['隐私政策', '使用条款', '联系我们'] },
              ].map(col => (
                <div key={col.title}>
                  <h4 style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: S.navy, marginBottom: 12 }}>{col.title}</h4>
                  {col.items.map(item => (
                    <div key={item} style={{ fontSize: 13, color: S.gray, marginBottom: 8, cursor: 'pointer' }}>{item}</div>
                  ))}
                </div>
              ))}
            </div>
            <div style={{ borderTop: `1px solid ${S.border}`, paddingTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: S.gray, letterSpacing: '0.05em' }}>© 2026 FORGE 智能情报 版权所有</span>
              <div style={{ display: 'flex', gap: 12, fontSize: 16 }}>
                <span style={{ cursor: 'pointer' }}>📡</span>
                <span style={{ cursor: 'pointer' }}>✉️</span>
                <span style={{ cursor: 'pointer' }}>🎙️</span>
              </div>
            </div>
          </footer>
        </main>
        {/* Right preview panel - editorial style */}
        <div style={{ width: 380, borderLeft: `1px solid ${S.border}`, background: S.bg, flexShrink: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {hoveredArticle ? (
            <div style={{ height: '100%', overflow: 'auto' }}>
              {/* Article header */}
              <div style={{ padding: '24px 24px 0', borderBottom: `1px solid ${S.border}`, paddingBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ background: S.coral, color: '#fff', padding: '3px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em' }}>{CAT[hoveredArticle.category] || hoveredArticle.category}</span>
                    <span style={{ fontSize: 10, color: S.gray, letterSpacing: '0.05em' }}>{hoveredArticle.source_id.replace(/^[GC]-/, '').replace(/-/g, ' ')}</span>
                  </div>
                  <button
                    onClick={() => {
                      setHoveredArticle(null);
                      setArticleDetail(null);
                      setKeywordArticles(null);
                      setSummaryText('');
                      setSummaryLoading(false);
                      setTranslatedText('');
                      setTranslateLoading(false);
                    }}
                    title={`返回${tab === 'daily' ? '日报' : tab === 'weekly' ? '周报' : '月报'}`}
                    style={{
                      padding: '4px 10px',
                      background: 'transparent',
                      border: `1px solid ${S.border}`,
                      borderRadius: 2,
                      fontSize: 11,
                      fontWeight: 600,
                      color: S.gray,
                      cursor: 'pointer',
                      letterSpacing: '0.05em',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = S.navy; e.currentTarget.style.borderColor = S.navy; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = S.gray; e.currentTarget.style.borderColor = S.border; }}
                  >
                    ← 返回{tab === 'daily' ? '日报' : tab === 'weekly' ? '周报' : '月报'}
                  </button>
                </div>
                <h3 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, lineHeight: 1.35, margin: '0 0 12px', color: S.navy }}>{hoveredArticle.title}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: S.gray }}>
                  {hoveredArticle.published_at && <span>{new Date(hoveredArticle.published_at).toLocaleString('zh-CN')}</span>}
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ display: 'inline-block', width: 40, height: 4, background: S.border, borderRadius: 2, overflow: 'hidden' }}>
                      <span style={{ display: 'block', height: '100%', width: `${hoveredArticle.importance_score * 100}%`, background: hoveredArticle.importance_score >= 0.7 ? S.coral : S.navy, borderRadius: 2 }} />
                    </span>
                    <span>{(hoveredArticle.importance_score * 10).toFixed(1)}</span>
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                  <a href={user ? hoveredArticle.url : undefined} onClick={(e) => { if (!user) { e.preventDefault(); setShowAuthModal(true); } }} target="_blank" rel="noopener noreferrer" style={{ padding: '6px 14px', background: S.accent, color: '#fff', fontSize: 11, fontWeight: 600, textDecoration: 'none', borderRadius: 2, letterSpacing: '0.03em', cursor: 'pointer' }}>跳转原文</a>
                  <button onClick={() => requireAuth(() => {
                    if (!hoveredArticle) return;
                    try {
                      const saved = localStorage.getItem('forge_workspaces');
                      const workspaces = saved ? JSON.parse(saved) : [{ id: 'ws-1', name: '工作区 1', cards: [], camera: { x: 0, y: 0, z: 1 } }];
                      const activeId = localStorage.getItem('forge_active_ws') || workspaces[0].id;
                      const wsIdx = workspaces.findIndex((w: any) => w.id === activeId);
                      const ws = wsIdx >= 0 ? workspaces[wsIdx] : workspaces[0];
                      if (ws.cards.some((c: any) => c.id === hoveredArticle.id)) {
                        setToastMsg('该文章已在画布中');
                        setTimeout(() => setToastMsg(''), 2000);
                        return;
                      }
                      // IMMUTABLE: rebuild ws.cards with new card appended
                      let group = ws.cards.find((c: any) => c.type === 'group' && c.isDefault);
                      let newWsCards = [...ws.cards];
                      if (!group) {
                        group = {
                          id: 'group-' + Date.now(),
                          type: 'group',
                          isDefault: true,
                          x: 100,
                          y: 100,
                          label: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} 文章`; })(),
                        };
                        newWsCards = [...newWsCards, group];
                      }
                      const inGroup = newWsCards.filter((c: any) => c.type === 'article' && c.groupId === group.id);
                      const cardW = 260;
                      const cardH = 150;
                      const gap = 16;
                      let newX: number, newY: number;
                      if (inGroup.length === 0) {
                        newX = group.x + gap;
                        newY = group.y + gap;
                      } else {
                        newX = Math.min(...inGroup.map((c: any) => c.x));
                        const maxBottom = Math.max(...inGroup.map((c: any) => c.y + cardH));
                        newY = maxBottom + gap;
                      }
                      const newCard = {
                        id: hoveredArticle.id,
                        type: 'article',
                        groupId: group.id,
                        x: newX,
                        y: newY,
                        article: {
                          id: hoveredArticle.id,
                          title: hoveredArticle.title,
                          url: hoveredArticle.url,
                          source_id: hoveredArticle.source_id,
                          category: hoveredArticle.category,
                          tags: hoveredArticle.tags || [],
                          importance_score: hoveredArticle.importance_score,
                          published_at: hoveredArticle.published_at,
                        }
                      };
                      newWsCards = [...newWsCards, newCard];
                      const newWs = { ...ws, cards: newWsCards };
                      const newWorkspaces = wsIdx >= 0
                        ? workspaces.map((w: any, i: number) => i === wsIdx ? newWs : w)
                        : [...workspaces.slice(1), newWs];
                      localStorage.setItem('forge_workspaces', JSON.stringify(newWorkspaces));
                      setToastMsg('已添加到画布');
                      setTimeout(() => setToastMsg(''), 2000);
                    } catch (e) {
                      setToastMsg('添加失败');
                      setTimeout(() => setToastMsg(''), 2000);
                    }
                  })} style={{ padding: '6px 14px', border: `1px solid ${S.border}`, background: 'transparent', fontSize: 11, fontWeight: 600, cursor: 'pointer', color: S.navy, borderRadius: 2 }}>+ 信息处理</button>
                  {(() => {
                    const _t = articleDetail?.content || hoveredArticle?.title || '';
                    const _cjk = (_t.match(/[\u4e00-\u9fff]/g) || []).length;
                    const _looksChinese = _t.length > 0 && _cjk / _t.length > 0.2;
                    return !_looksChinese && _t.length > 0;
                  })() && (
                    <button onClick={() => requireAuth(() => {
                      if (translatedText || translateLoading) return;
                      setTranslateLoading(true);
                      const text = articleDetail?.content || hoveredArticle?.title || '';
                      const apiBase = (typeof window !== 'undefined' && window.location.origin) || '';
                      window.fetch(apiBase + '/api/v1/generate/translate', {
                        method: 'POST', headers: {'Content-Type':'application/json'},
                        body: JSON.stringify({ text: text.slice(0, 6000), target_lang: 'zh' })
                      }).then(r => r.body!.getReader()).then(async reader => {
                        let result = '';
                        const decoder = new TextDecoder();
                        while (true) {
                          const { done, value } = await reader.read();
                          if (done) break;
                          const chunk = decoder.decode(value);
                          for (const line of chunk.split('\n')) {
                            if (line.startsWith('data: ')) {
                              try {
                                const dd = JSON.parse(line.slice(6));
                                if (dd.text) { result += dd.text; setTranslatedText(result); }
                              } catch {}
                            }
                          }
                        }
                        setTranslateLoading(false);
                      }).catch(() => setTranslateLoading(false));
                    })} style={{ padding: '6px 14px', border: `1px solid ${S.coral}`, background: translatedText ? S.coral : 'transparent', color: translatedText ? '#fff' : S.coral, fontSize: 11, fontWeight: 600, cursor: 'pointer', borderRadius: 2 }}>
                      {translateLoading ? '翻译中...' : translatedText ? '已翻译' : '翻译为中文'}
                    </button>
                  )}
                </div>
              </div>
              {/* Tags */}
              {hoveredArticle.tags?.length > 0 && (
                <div style={{ padding: '14px 24px', borderBottom: `1px solid ${S.border}`, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {hoveredArticle.tags.slice(0, 6).map(tag => (
                    <span key={tag} style={{ fontSize: 11, color: S.navy, border: `1px solid ${S.border}`, padding: '3px 10px', fontWeight: 500, letterSpacing: '0.02em' }}>{tag}</span>
                  ))}
                </div>
              )}
              {/* Summary */}
              {(articleDetail?._showSummary || summaryText) && (
                <div style={{ margin: '0 24px', padding: '16px 20px', background: S.accent, borderRadius: 2, color: '#fff' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', marginBottom: 8, opacity: 0.7 }}>AI 内容摘要</div>
                  {summaryLoading ? (
                    <div style={{ fontSize: 13, opacity: 0.7, fontStyle: 'italic' }}>正在生成摘要...</div>
                  ) : summaryText ? (
                    <p style={{ fontFamily: S.serif, fontSize: 13, lineHeight: 1.8, margin: 0 }}>{summaryText}</p>
                  ) : null}
                </div>
              )}
              {/* Content - hide when showing summary */}
              {!articleDetail?._showSummary && (
              <div style={{ padding: '20px 24px 32px' }}>
                {translatedText && (
                  <div style={{ marginBottom: 24, padding: '16px 20px', background: '#fef2ec', borderLeft: `3px solid ${S.coral}`, borderRadius: 2 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: S.coral, marginBottom: 8 }}>中文翻译</div>
                    <div style={{ fontFamily: S.sans, fontSize: 14, color: '#2a2a2a', lineHeight: 2 }}>
                      {translatedText.split('\n').filter((l: string) => l.trim().length > 0).map((p: string, i: number) => (
                        <p key={i} style={{ margin: '0 0 12px' }}>{p.trim()}</p>
                      ))}
                    </div>
                  </div>
                )}
                {detailLoading ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[...Array(6)].map((_, i) => (
                      <div key={i} style={{ height: 14, background: S.border, borderRadius: 2, width: i === 5 ? '60%' : '100%', opacity: 0.5 }} />
                    ))}
                  </div>
                ) : articleDetail?.content ? (
                  <div style={{ fontFamily: S.sans, fontSize: 14, color: '#2a2a2a', lineHeight: 2 }}>
                    {articleDetail.content.split('\n').filter((l: string) => l.trim().length > 0).slice(0, 50).map((p: string, i: number) => (
                      <p key={i} style={{ margin: '0 0 16px', textAlign: 'justify' }}>{p.trim()}</p>
                    ))}
                  </div>
                ) : (
                  <div style={{ color: S.gray, fontSize: 13, fontStyle: 'italic' }}>暂无正文内容</div>
                )}
              </div>
              )}
            </div>
          ) : keywordArticles ? (
            <div style={{ height: '100%', overflow: 'auto' }}>
              <div style={{ padding: '20px 24px 16px', borderBottom: `1px solid ${S.border}` }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontFamily: S.serif, fontSize: 18, fontWeight: 700, color: S.navy }}>{keywordArticles.keyword}</div>
                    <div style={{ fontSize: 11, color: S.gray, marginTop: 2 }}>{keywordArticles.items.length} 篇相关文章</div>
                  </div>
                  <button onClick={() => setKeywordArticles(null)} style={{ background: 'none', border: `1px solid ${S.border}`, padding: '4px 12px', fontSize: 11, cursor: 'pointer', color: S.gray }}>返回日报</button>
                </div>
              </div>
              <div style={{ padding: '8px 24px 24px' }}>
                {keywordArticles.items.map((a, i) => (
                  <div key={a.id} onClick={() => { setHoveredArticle(a); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); setTranslatedText(''); setTranslateLoading(false); api.getArticle(a.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(a.id); }).catch(() => setDetailLoading(false)); }}
                    style={{ display: 'flex', gap: 12, padding: '12px 0', borderBottom: i < keywordArticles.items.length - 1 ? `1px solid ${S.border}` : 'none', cursor: 'pointer', alignItems: 'stretch' }}>
                    <span style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: i < 3 ? S.coral : S.gray, lineHeight: 1, minWidth: 24, paddingTop: 2 }}>{String(i + 1).padStart(2, '0')}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.4, color: S.navy, marginBottom: 4 }}>{a.title}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: S.gray }}>
                        <span>{a.source_id.replace(/^[GC]-/, '').replace(/-/g, ' ')}</span>
                        <span>·</span>
                        <span>热度 {(a.importance_score * 10).toFixed(1)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ height: '100%', overflow: 'auto' }}>
              {/* Daily Briefing Header */}
              <div style={{ padding: '20px 24px 16px', borderBottom: `1px solid ${S.border}` }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontFamily: S.serif, fontSize: 18, fontWeight: 700, color: S.navy }}>{tab === 'daily' ? 'AI 日报' : tab === 'weekly' ? '本周要闻' : '本月要闻'}</div>
                    <div style={{ fontSize: 11, color: S.gray, marginTop: 2 }}>{tab === 'daily' ? (briefing?.date || '') : `${dateRange(tab).since} — ${dateRange(tab).until || ''}`}</div>
                  </div>
                  {briefing?.total_articles && <div style={{ fontSize: 11, color: S.gray }}>共 {briefing.total_articles} 篇</div>}
                </div>
              </div>

              {tab !== 'daily' ? (
                <div style={{ padding: '16px 24px 24px' }}>
                  {articles.slice(0, 10).map((a, i) => (
                    <div key={a.id} onClick={() => { setHoveredArticle(a); setKeywordArticles(null); setDetailLoading(true); setArticleDetail(null); setSummaryText(''); setSummaryLoading(false); setTranslatedText(''); setTranslateLoading(false); api.getArticle(a.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(a.id); }).catch(() => setDetailLoading(false)); }}
                      style={{ display: 'flex', gap: 12, padding: '12px 0', borderBottom: i < 9 ? `1px solid ${S.border}` : 'none', cursor: 'pointer', alignItems: 'flex-start' }}>
                      <span style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: i < 3 ? S.coral : S.gray, lineHeight: 1, minWidth: 24, paddingTop: 2 }}>{String(i + 1).padStart(2, '0')}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.4, color: S.navy, marginBottom: 4 }}>{a.title.length > 50 ? a.title.slice(0, 50) + '...' : a.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: S.gray }}>
                          <span>{CAT[a.category] || a.category}</span>
                          <span>·</span>
                          <span>重要度 {(a.importance_score * 10).toFixed(1)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : briefingLoading ? (
                <div style={{ padding: '24px' }}>
                  {[...Array(4)].map((_, i) => (
                    <div key={i} style={{ marginBottom: 20 }}>
                      <div style={{ height: 14, background: S.border, borderRadius: 2, width: '40%', marginBottom: 8, opacity: 0.5 }} />
                      <div style={{ height: 12, background: S.border, borderRadius: 2, width: '100%', marginBottom: 4, opacity: 0.3 }} />
                      <div style={{ height: 12, background: S.border, borderRadius: 2, width: '80%', opacity: 0.3 }} />
                    </div>
                  ))}
                </div>
              ) : briefing?.sections?.length > 0 ? (
                <div style={{ padding: '0 24px 24px' }}>
                  {briefing.summary && (
                    <div style={{ margin: '16px 0', background: S.accent, borderRadius: 2, padding: '16px 20px', color: '#fff' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', marginBottom: 6, opacity: 0.7 }}>综合判断</div>
                      <p style={{ fontFamily: S.serif, fontStyle: 'italic', fontSize: 13, lineHeight: 1.6, margin: 0 }}>&ldquo;{briefing.summary}&rdquo;</p>
                    </div>
                  )}
                  {briefing.sections.map((sec: any, i: number) => (
                    <div key={i} style={{ padding: '16px 0', borderBottom: i < briefing.sections.length - 1 ? `1px solid ${S.border}` : 'none' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <span style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700, color: i < 3 ? S.coral : S.navy, lineHeight: 1, minWidth: 24 }}>{String(i + 1).padStart(2, '0')}</span>
                        <span style={{ fontSize: 14, fontWeight: 700, color: S.navy }}>{sec.title || sec.category}</span>
                        {sec.article_count && <span style={{ fontSize: 10, color: S.gray }}>{sec.article_count}篇</span>}
                      </div>
                      <p style={{ fontSize: 13, color: '#444', lineHeight: 1.8, margin: '0 0 8px 32px' }}>{sec.content}</p>
                      {sec.articles && sec.articles.length > 0 && (
                        <div style={{ marginLeft: 32, marginTop: 6 }}>
                          {sec.articles.slice(0, 5).map((art: any, ai: number) => (
                            <div
                              key={art.id}
                              onClick={() => {
                                setHoveredArticle(art);
                                setKeywordArticles(null);
                                setDetailLoading(true);
                                setArticleDetail(null);
                                setSummaryText('');
                                setSummaryLoading(false);
                                setTranslatedText('');
                                setTranslateLoading(false);
                                api.getArticle(art.id).then(d => { setArticleDetail(d); setDetailLoading(false); trackView(art.id); }).catch(() => setDetailLoading(false));
                              }}
                              style={{
                                display: 'flex',
                                gap: 8,
                                alignItems: 'flex-start',
                                padding: '6px 0',
                                borderTop: ai === 0 ? `1px dashed ${S.border}` : 'none',
                                cursor: 'pointer',
                                fontSize: 12,
                                color: S.navy,
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = S.coral)}
                              onMouseLeave={(e) => (e.currentTarget.style.color = S.navy)}
                            >
                              <span style={{ color: S.gray, minWidth: 14, fontSize: 10, paddingTop: 2 }}>{ai + 1}.</span>
                              <span style={{ flex: 1, lineHeight: 1.5 }}>
                                {art.title && art.title.length > 48 ? art.title.slice(0, 48) + '…' : art.title}
                                {typeof art.importance_score === 'number' && (
                                  <span style={{ marginLeft: 6, fontSize: 10, color: S.gray }}>{(art.importance_score * 10).toFixed(1)}</span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: 24, color: S.gray, fontSize: 13 }}>暂无日报数据</div>
              )}
            </div>
          )}
        </div>

        </div>
        )}
      </div>
    {toastMsg && (
      <div style={{
        position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
        background: S.accent, color: '#fff', padding: '12px 24px',
        fontFamily: S.serif, fontSize: 14, zIndex: 1000,
        boxShadow: '0 4px 16px rgba(0,0,0,0.15)', fontWeight: 600, letterSpacing: '0.05em',
      }}>
        ✓ {toastMsg}
      </div>
    )}

    {/* Auth Modal */}
    {showAuthModal && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        onClick={() => setShowAuthModal(false)}>
        <div style={{ background: S.bg, padding: '40px 36px', width: 380, position: 'relative' }}
          onClick={e => e.stopPropagation()}>
          <button onClick={() => setShowAuthModal(false)} style={{ position: 'absolute', top: 12, right: 16, background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: S.gray }}>×</button>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke={S.navy} strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
                <rect x="2" y="2" width="28" height="28" rx="2"/>
                <path d="M9 22V10h10M9 16h8" fill="none"/>
                <line x1="22" y1="10" x2="22" y2="22"/>
              </svg>
              <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 18, letterSpacing: 3, color: S.navy }}>FORGE</span>
            </div>
            <p style={{ fontFamily: S.serif, fontSize: 18, fontWeight: 700, color: S.navy, margin: '0 0 6px' }}>登录后解锁更多功能</p>
            <p style={{ fontSize: 13, color: S.gray, margin: 0 }}>登录即可使用信息处理、原文阅读、AI 摘要、翻译等功能</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button onClick={() => { setShowAuthModal(false); router.push('/auth'); }}
              style={{ width: '100%', padding: '14px', background: S.accent, color: '#fff', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: S.sans, letterSpacing: '0.05em' }}>
              登录 / 注册
            </button>
            <button onClick={() => setShowAuthModal(false)}
              style={{ width: '100%', padding: '12px', background: 'transparent', color: S.gray, border: `1px solid ${S.border}`, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: S.sans }}>
              继续浏览
            </button>
          </div>
        </div>
      </div>
    )}
    </div>
  );
}
