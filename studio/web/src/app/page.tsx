'use client';
import { useEffect, useState, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import PipelineView from '@/components/PipelineView';

interface Article {
  id: string; title: string; url: string; source_id: string;
  category: string; tags: string[]; importance_score: number;
  content_signal?: number; published_at: string | null; author?: string; image_url?: string | null;
}
interface Stats { total: number; today: number; categories: Record<string, number>; }

const CAT: Record<string, string> = {
  paper: '论文', model_release: '模型发布', open_source: '开源项目', funding: '融资动态',
  product_launch: '产品发布', opinion: '观点洞察', industry_report: '行业报告', tutorial: '教程资源',
  policy: '政策法规', market_data: '市场数据', api_update: 'API 更新', tool_review: '工具测评',
};

function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  return Math.floor(diff / 86400) + '天前';
}

function dateRange(tab: string): { since: string; until?: string } {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (tab === 'daily') return { since: fmt(today) };
  if (tab === 'weekly') {
    const day = today.getDay();
    const daysFromMon = day === 0 ? 6 : day - 1;
    const thisMon = new Date(today); thisMon.setDate(today.getDate() - daysFromMon);
    return { since: fmt(thisMon), until: fmt(today) };
  }
  const thisMonth1 = new Date(today.getFullYear(), today.getMonth(), 1);
  const day2 = today.getDay();
  const daysFromMon2 = day2 === 0 ? 6 : day2 - 1;
  const thisMon2 = new Date(today); thisMon2.setDate(today.getDate() - daysFromMon2);
  return { since: fmt(thisMonth1), until: fmt(thisMon2) };
}

function srcLabel(id: string): string {
  return id.replace(/^[GC]-/, '').replace(/-/g, ' ');
}

const PHASES = [
  { label: '规则系统', pct: 8, title: '规则与专家系统时代', desc: '基于人工编写的 if-else 规则和知识库，AI 只能处理预定义场景。代表：MYCIN 医疗诊断系统、国际象棋程序。', kw: '专家系统 · 知识库 · 符号推理 · 决策树' },
  { label: '机器学习', pct: 24, title: '统计机器学习时代', desc: '从数据中自动学习模式，无需显式编程。SVM、随机森林、推荐系统开始大规模商用。', kw: '监督学习 · 特征工程 · SVM · 随机森林' },
  { label: '深度学习', pct: 40, title: '深度学习革命', desc: 'CNN/RNN 突破图像和语音识别瓶颈，GPU 算力驱动模型规模跃升。AlphaGo 击败人类棋手。', kw: 'CNN · RNN · GPU · AlphaGo · ImageNet' },
  { label: '基础大模型', pct: 56, title: '基础大模型涌现', desc: 'Transformer 架构统一 NLP/CV，GPT/BERT 开启预训练+微调范式，涌现出通用语言理解能力。', kw: 'Transformer · GPT · BERT · 预训练 · 涌现' },
  { label: '智能体 AI', pct: 72, title: '智能体 AI 与基础大模型时代', desc: 'AI 正从单一模型推理走向多智能体协作，具身智能开始落地。基础模型能力持续突破，开源与闭源路线分化加剧。端侧推理与云端协同成为新战场。', kw: '多智能体 · 具身智能 · 开闭源分化 · 端云协同' },
  { label: '通用智能', pct: 92, title: '通用人工智能（AGI）', desc: '尚未到达。目标：AI 具备跨领域的通用推理、自主学习和创造能力，达到或超越人类认知水平。', kw: '跨领域推理 · 自主学习 · 意识 · 对齐问题' },
];

type Tab = 'daily' | 'weekly' | 'monthly';
type View = 'all' | 'foryou';
type SideTab = 'aggregation' | 'processing' | 'knowledge' | 'api' | 'bookmarks' | 'subscriptions';

const MODULE_SRC: Record<Exclude<SideTab, 'aggregation'>, string> = {
  processing: '/forge-design/Forge%20Pipeline.html',
  knowledge: '/forge-design/Forge%20Knowledge.html',
  api: '/forge-design/Forge%20API.html',
  bookmarks: '/forge-design/Forge%20Bookmarks.html',
  subscriptions: '/forge-design/Forge%20Subscriptions.html',
};
const MODULE_TITLE: Record<Exclude<SideTab, 'aggregation'>, string> = {
  processing: '信息处理 · Pipeline',
  knowledge: '知识库 · Knowledge',
  api: '各类接口 · API',
  bookmarks: '收藏 · Bookmarks',
  subscriptions: '订阅源 · Subscriptions',
};

export default function Page() {
  const { user } = useAuth();
  const router = useRouter();

  const [articles, setArticles] = useState<Article[]>([]);
  const [allArticles, setAllArticles] = useState<Article[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [insight, setInsight] = useState('');
  const [insightRecommended, setInsightRecommended] = useState<any[]>([]);
  const [periodInsight, setPeriodInsight] = useState('');
  const [periodChanges, setPeriodChanges] = useState<any>(null);
  const [briefing, setBriefing] = useState<any>(null);

  const [tab, setTab] = useState<Tab>('daily');
  const [view, setView] = useState<View>('all');
  const [sideTab, setSideTabState] = useState<SideTab>('aggregation');
  const [sideTabReady, setSideTabReady] = useState(false);
  const setSideTab = (v: SideTab) => {
    setSideTabState(v);
    if (typeof window !== 'undefined') localStorage.setItem('forge_side_tab', v);
  };

  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [articleCount, setArticleCount] = useState(0);
  const [heroIdx, setHeroIdx] = useState(0);
  const [phaseIdx, setPhaseIdx] = useState(4);
  const [activeKw, setActiveKw] = useState<string | null>(null);

  const [selected, setSelected] = useState<Article | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [translatedText, setTranslatedText] = useState('');
  const [translateLoading, setTranslateLoading] = useState(false);

  const [toastMsg, setToastMsg] = useState('');

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = (m: string) => {
    setToastMsg(m);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 1800);
  };

  // 本地免登录：所有交互直接放行
  const requireAuth = (action: () => void) => { action(); };

  useEffect(() => {
    try {
      const saved = localStorage.getItem('forge_side_tab') as SideTab | null;
      if (saved && saved !== sideTab) setSideTabState(saved);
    } catch {}
    setSideTabReady(true);
  }, []);

  const loadAll = async () => {
    try {
      api.getDailyBriefing().then(d => setBriefing(d)).catch(() => {});
      if (tab !== 'daily') {
        api.getPeriodInsight(tab).then((d: any) => setPeriodInsight(d.insight || '')).catch(() => {});
        api.getPeriodChanges(tab).then((d: any) => setPeriodChanges(d)).catch(() => {});
      } else {
        setPeriodInsight(''); setPeriodChanges(null);
      }
      const [allData, statsData, insightData] = await Promise.all([
        api.getFeed({ limit: '500', page: '1', ...dateRange(tab) } as any),
        api.getStats(),
        api.getDailyInsight().catch(() => ({ insight: '', article_count: 0 })),
      ]);
      setAllArticles(allData.items || []);
      setStats(statsData);
      setInsight((insightData as any).insight || '');
      setInsightRecommended((insightData as any).recommended || []);
    } catch {}
  };
  const loadFiltered = async () => {
    try {
      const feedData = await api.getFeed({ limit: '500', page: '1', ...dateRange(tab), ...(catFilter ? { category: catFilter } : {}) } as any);
      setArticles(feedData.items || []);
      setArticleCount(feedData.total || 0);
    } catch {}
  };

  useEffect(() => { loadAll(); const t = setInterval(loadAll, 60000); return () => clearInterval(t); }, [tab]);
  useEffect(() => { loadFiltered(); }, [tab, catFilter]);

  const dedup = (list: Article[], max: number): Article[] => {
    const seen: string[] = [];
    const result: Article[] = [];
    for (const a of list) {
      const norm = a.title.replace(/[\d.]+[BKMGT]?/gi, '').replace(/[^\u4e00-\u9fff\w]/g, '').toLowerCase().slice(0, 20);
      if (seen.some(s => s === norm || (norm.length > 6 && s.startsWith(norm.slice(0, 10))))) continue;
      seen.push(norm);
      result.push(a);
      if (result.length >= max) break;
    }
    return result;
  };

  const topStories = useMemo(
    () => dedup([...allArticles].filter(a => a.importance_score >= 0.5), 8),
    [allArticles]
  );
  const hero = topStories[heroIdx % Math.max(topStories.length, 1)] || allArticles[0];
  const topHeat = useMemo(
    () => dedup([...allArticles].sort((a, b) => b.importance_score - a.importance_score), 5),
    [allArticles]
  );
  const topKeywords = useMemo(() => {
    const kw: Record<string, number> = {};
    allArticles.forEach(a => a.tags?.forEach(t => { kw[t] = (kw[t] || 0) + 1; }));
    return Object.entries(kw).sort((a, b) => b[1] - a[1]).slice(0, 20);
  }, [allArticles]);

  const gridArticles = useMemo(() => {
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
    if (activeKw) {
      list = list.filter(a =>
        (a.tags && a.tags.includes(activeKw)) ||
        a.title.includes(activeKw)
      );
    }
    return list;
  }, [articles, search, activeKw]);

  const cats = useMemo(() => stats ? Object.entries(stats.categories).sort((a, b) => b[1] - a[1]) : [], [stats]);

  const fyPicks = useMemo(() => {
    return dedup([...allArticles].sort((a, b) => b.importance_score - a.importance_score), 12);
  }, [allArticles]);
  const fyHero = fyPicks[0];
  const fyStack = fyPicks.slice(1, 5);
  const fyGrid = fyPicks.slice(1, 7);

  const trackView = (id: string) => { try { api.recordAction(id, 'view'); } catch {} };

  const pickArticle = (a: Article, opts?: { summary?: boolean }) => {
    setSelected(a);
    setSelectedDetail(null);
    setDetailLoading(true);
    setSummaryText('');
    setSummaryLoading(false);
    setShowSummary(!!opts?.summary);
    setTranslatedText('');
    setTranslateLoading(false);
    api.getArticle(a.id).then(d => {
      setSelectedDetail(d);
      setDetailLoading(false);
      trackView(a.id);
      if (opts?.summary) runSummary(a, d);
    }).catch(() => setDetailLoading(false));
  };

  const runSummary = (a: Article, detail?: any) => {
    if (summaryLoading) return;
    setSummaryLoading(true); setShowSummary(true);
    const text = (detail?.content || selectedDetail?.content || a.title || '').slice(0, 4000);
    const apiBase = (typeof window !== 'undefined' && window.location.origin) || '';
    fetch(apiBase + '/api/v1/generate/article', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gemini-3.1-flash-lite-preview', prompt: '请用中文用 3-5 句话摘要以下内容的核心要点，简洁专业：\n\n' + text }),
    }).then(r => r.body!.getReader()).then(async (reader) => {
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
              if (dd.text) { result += dd.text; setSummaryText(result); }
            } catch {}
          }
        }
      }
      setSummaryLoading(false);
    }).catch(() => setSummaryLoading(false));
  };

  const runTranslate = () => {
    if (translatedText || translateLoading) return;
    setTranslateLoading(true);
    const text = (selectedDetail?.content || selected?.title || '').slice(0, 6000);
    const apiBase = (typeof window !== 'undefined' && window.location.origin) || '';
    fetch(apiBase + '/api/v1/generate/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, target_lang: 'zh' }),
    }).then(r => r.body!.getReader()).then(async (reader) => {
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
  };

  const addToWorkspace = (a: Article) => {
    try {
      const saved = localStorage.getItem('forge_workspaces');
      const workspaces = saved ? JSON.parse(saved) : [{ id: 'ws-1', name: '工作区 1', cards: [], camera: { x: 0, y: 0, z: 1 } }];
      const activeId = localStorage.getItem('forge_active_ws') || workspaces[0].id;
      const wsIdx = workspaces.findIndex((w: any) => w.id === activeId);
      const ws = wsIdx >= 0 ? workspaces[wsIdx] : workspaces[0];
      if (ws.cards.some((c: any) => c.id === a.id)) { toast('该文章已在画布中'); return; }
      let group = ws.cards.find((c: any) => c.type === 'group' && c.isDefault);
      let newCards = [...ws.cards];
      if (!group) {
        group = { id: 'group-' + Date.now(), type: 'group', isDefault: true, x: 100, y: 100, label: `${new Date().toISOString().slice(0, 10)} 文章` };
        newCards = [...newCards, group];
      }
      const inGroup = newCards.filter((c: any) => c.type === 'article' && c.groupId === group.id);
      const gap = 16, cardH = 150;
      let nx: number, ny: number;
      if (inGroup.length === 0) { nx = group.x + gap; ny = group.y + gap; }
      else { nx = Math.min(...inGroup.map((c: any) => c.x)); ny = Math.max(...inGroup.map((c: any) => c.y + cardH)) + gap; }
      newCards = [...newCards, {
        id: a.id, type: 'article', groupId: group.id, x: nx, y: ny,
        article: { id: a.id, title: a.title, url: a.url, source_id: a.source_id, category: a.category, tags: a.tags || [], importance_score: a.importance_score, published_at: a.published_at },
      }];
      const newWs = { ...ws, cards: newCards };
      const newWorkspaces = wsIdx >= 0 ? workspaces.map((w: any, i: number) => i === wsIdx ? newWs : w) : [newWs, ...workspaces];
      localStorage.setItem('forge_workspaces', JSON.stringify(newWorkspaces));
      toast('已添加到画布');
    } catch {
      toast('添加失败');
    }
  };

  const setKw = (kw: string) => {
    if (activeKw === kw) { setActiveKw(null); toast('已清除关键词筛选'); }
    else { setActiveKw(kw); toast('筛选关键词：' + kw); }
  };

  const goNav = (key: SideTab) => { setSideTab(key); };

  if (!sideTabReady) return <div style={{ background: 'var(--bg)', minHeight: '100vh' }} />;

  const detailVisible = sideTab === 'aggregation' && (view === 'all' || view === 'foryou');
  const shellMode = view;

  return (
    <>
      {/* ===== TOP BAR ===== */}
      <header className="topbar">
        <div className="tb-brand">
          <span className="mark">FI</span>
          <span className="name">FORGE</span>
        </div>
        {sideTab === 'aggregation' ? (
          <nav className="tb-seg">
            {(['daily', 'weekly', 'monthly'] as const).map(t => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'daily' ? '今日' : t === 'weekly' ? '本周' : '本月'}
              </button>
            ))}
          </nav>
        ) : (
          <div style={{ flex: 1 }} />
        )}
        <div className="tb-right">
          {sideTab === 'aggregation' && (
            <div className="view-toggle" role="tablist">
              <button className={`vt ${view === 'all' ? 'on' : ''}`} onClick={() => setView('all')}>
                <span className="vt-ico">◎</span>
                <span>全部信息</span>
                <span className="vt-badge">{stats?.today ?? articleCount ?? 0}</span>
              </button>
              <button className={`vt ${view === 'foryou' ? 'on' : ''}`} onClick={() => { setView('foryou'); toast('已切换到「为你推荐」'); }}>
                <span className="vt-ico">★</span>
                <span>为你推荐</span>
                <span className="vt-badge">{fyPicks.length}</span>
              </button>
            </div>
          )}
          {user && (
            <button className="user-chip" onClick={() => router.push('/settings')}>
              <span className="av">{(user.display_name || 'U')[0].toUpperCase()}</span>
              {user.display_name}
            </button>
          )}
        </div>
      </header>

      <div className="shell" data-mode={shellMode} data-side={sideTab}>
        {/* ===== LEFT NAV ===== */}
        <aside className="nav">
          <button className={`item ${sideTab === 'aggregation' ? 'on' : ''}`} onClick={() => goNav('aggregation')}>信息聚合</button>
          <button className={`item ${sideTab === 'processing' ? 'on' : ''}`} onClick={() => goNav('processing')}>信息处理</button>
          <button className={`item ${sideTab === 'knowledge' ? 'on' : ''}`} onClick={() => goNav('knowledge')}>知识库</button>
          <button className={`item ${sideTab === 'api' ? 'on' : ''}`} onClick={() => goNav('api')}>各类接口</button>
          <div className="group">Workspace</div>
          <button className={`item ${sideTab === 'bookmarks' ? 'on' : ''}`} onClick={() => goNav('bookmarks')}>收藏</button>
          <button className={`item ${sideTab === 'subscriptions' ? 'on' : ''}`} onClick={() => goNav('subscriptions')}>订阅源</button>
        </aside>

        {/* ===== MAIN ===== */}
        <main className="main">
          {sideTab === 'processing' ? (
            <PipelineView />
          ) : sideTab === 'knowledge' || sideTab === 'api' || sideTab === 'bookmarks' || sideTab === 'subscriptions' ? (
            <div style={{ height: 'calc(100vh - 48px)', overflow: 'hidden', margin: '-40px -28px -60px' }}>
              <iframe
                src={MODULE_SRC[sideTab]}
                title={MODULE_TITLE[sideTab]}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block', background: 'var(--bg)' }}
              />
            </div>
          ) : view === 'all' ? (
            <ViewAll
              tab={tab}
              stats={stats}
              phaseIdx={phaseIdx} setPhaseIdx={setPhaseIdx}
              periodChanges={periodChanges}
              topKeywords={topKeywords}
              allArticlesCount={allArticles.length}
              hero={hero} topStories={topStories} heroIdx={heroIdx} setHeroIdx={setHeroIdx}
              topHeat={topHeat}
              insight={insight} periodInsight={periodInsight}
              fyHero={fyHero} fyStack={fyStack}
              gridArticles={gridArticles} articleCount={articleCount}
              cats={cats} catFilter={catFilter} setCatFilter={setCatFilter}
              search={search} setSearch={setSearch}
              activeKw={activeKw} setKw={setKw}
              selected={selected} pickArticle={pickArticle}
              toast={toast}
              requireAuth={requireAuth}
            />
          ) : (
            <ViewForYou
              fyHero={fyHero} fyGrid={fyGrid} fyPicks={fyPicks}
              stats={stats} allArticlesCount={allArticles.length}
              insight={insight}
              selected={selected} pickArticle={pickArticle}
              toast={toast}
            />
          )}
        </main>

        {/* ===== RIGHT DETAIL ===== */}
        {detailVisible && (
          <aside className="detail">
            {selected ? (
              <DetailArticle
                a={selected}
                detail={selectedDetail}
                loading={detailLoading}
                showSummary={showSummary}
                summaryText={summaryText}
                summaryLoading={summaryLoading}
                translatedText={translatedText}
                translateLoading={translateLoading}
                onClose={() => { setSelected(null); setSelectedDetail(null); setShowSummary(false); setSummaryText(''); setTranslatedText(''); }}
                onSummary={() => requireAuth(() => runSummary(selected, selectedDetail))}
                onTranslate={() => requireAuth(() => runTranslate())}
                onAddWorkspace={() => requireAuth(() => addToWorkspace(selected))}
                onOpen={() => window.open(selected.url, '_blank')}
                tab={tab}
              />
            ) : (
              <DetailBriefing tab={tab} briefing={briefing} articles={articles} onPick={pickArticle} />
            )}
          </aside>
        )}
      </div>

{/* Toast */}
      <div className="toast" hidden={!toastMsg}>{toastMsg}</div>

    </>
  );
}

/* ========= Sub-components ========= */

function ViewAll(props: any) {
  const {
    tab, stats, phaseIdx, setPhaseIdx, periodChanges,
    topKeywords, allArticlesCount,
    hero, topStories, heroIdx, setHeroIdx,
    topHeat, insight, periodInsight,
    fyHero, fyStack,
    gridArticles, articleCount,
    cats, catFilter, setCatFilter,
    search, setSearch,
    activeKw, setKw,
    selected, pickArticle,
    toast, requireAuth,
  } = props;
  const currentPhase = PHASES[phaseIdx];

  const onTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const pct = ((e.clientX - r.left) / r.width) * 100;
    const closest = PHASES.reduce((prev, curr, idx) => Math.abs(curr.pct - pct) < Math.abs(PHASES[prev].pct - pct) ? idx : prev, 0);
    setPhaseIdx(closest);
  };

  const maxKw = topKeywords[0]?.[1] || 1;
  const selectedId = selected?.id;

  return (
    <div className="view view-all fade-in">
      {/* ===== Timeline (daily only) ===== */}
      {tab === 'daily' ? (
        <section className="timeline">
          <div className="sh">
            <h2>AI 发展历程</h2>
            <span className="su">更新于 {new Date().toLocaleDateString('zh-CN')}</span>
          </div>
          <div className="tl-track" onClick={onTrackClick}>
            <div className="tl-fill" style={{ width: `${currentPhase.pct}%` }} />
            <div className="tl-knob" style={{ left: `${currentPhase.pct}%` }} />
          </div>
          <div className="tl-stages">
            {PHASES.map((p, i) => (
              <div key={p.label} className={`st ${i === phaseIdx ? 'on' : i < phaseIdx ? 'past' : 'future'}`} onClick={() => setPhaseIdx(i)}>
                {p.label}
              </div>
            ))}
          </div>
          <div className="stage-card">
            <span className="tag">{phaseIdx === 4 ? '当前阶段' : phaseIdx < 4 ? '历史阶段' : '展望阶段'}</span>
            <h3>{currentPhase.title}</h3>
            <p>{currentPhase.desc}</p>
            <div className="kw">关键词：<b>{currentPhase.kw}</b></div>
          </div>
        </section>
      ) : (
        <section className="timeline">
          <div className="sh">
            <h2>{tab === 'weekly' ? '本周回顾' : '本月盘点'}</h2>
            <span className="su">{dateRange(tab).since} — {dateRange(tab).until || ''}</span>
          </div>
          <div className="stage-card">
            <span className="tag">{tab === 'weekly' ? '过去 7 天' : '过去 30 天'}</span>
            <h3>{tab === 'weekly' ? 'AI 领域周变化' : 'AI 领域月变化'}</h3>
            {periodChanges?.headline && <p style={{ fontStyle: 'italic' }}>「{periodChanges.headline}」</p>}
            {periodChanges?.changes?.length > 0 ? (
              <div className="kw">{periodChanges.changes.slice(0, 4).map((c: any, i: number) => <div key={i} style={{ marginTop: 4 }}><b>{String(i + 1).padStart(2, '0')}</b> · {c.title}</div>)}</div>
            ) : <div className="kw">正在生成{tab === 'weekly' ? '本周' : '本月'}变化总结...</div>}
          </div>
        </section>
      )}

      {/* ===== Hero grid: kwpool + top-story | hot-list ===== */}
      <div className="hero-grid" style={{ alignItems: 'stretch' }}>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Keyword pool */}
          <div className="kwpool">
            <div className="kwpool-h">
              <h3>{tab === 'daily' ? 'AI 今日关键词' : tab === 'weekly' ? '本周热词' : '本月热词'}</h3>
              <span className="cnt">({allArticlesCount} articles)</span>
            </div>
            <div className="kw-chips">
              {topKeywords.map(([kw, cnt]: [string, number], i: number) => {
                const intensity = (cnt as number) / (maxKw as number);
                const cls = activeKw === kw ? 'kw-chip active' : i < 4 ? 'kw-chip hot' : intensity > 0.5 ? 'kw-chip warm' : 'kw-chip';
                return (
                  <span key={kw} className={cls} onClick={() => setKw(kw)}>
                    {kw} <span className="n">{cnt as number}</span>
                  </span>
                );
              })}
            </div>
          </div>

          {/* TOP STORY */}
          {hero && (
            <div className={`top-story ${selectedId === hero.id ? 'active' : ''}`} onClick={() => pickArticle(hero)}>
              <div className="ts-meta">
                <span className="big">TOP STORY</span>
                <span className="cat">{CAT[hero.category] || hero.category}</span>
                <span className="ago">{timeAgo(hero.published_at)}</span>
                <span className="author">{srcLabel(hero.source_id).toUpperCase()}</span>
              </div>
              <h2 className="ts-title">{hero.title}</h2>
              <div className="ts-tags">
                {hero.tags?.slice(0, 3).map((t: string) => <span key={t} className="t">{t}</span>)}
                <span className="heat">Heat: <b>{(hero.importance_score * 10).toFixed(1)}</b>
                  <span className="bar"><i style={{ width: `${Math.round(hero.importance_score * 100)}%`, position: 'absolute', top: '-1px', bottom: '-1px' }} /></span>
                  10
                </span>
              </div>
            </div>
          )}

          {/* Reader toolbar — 左列底部，margin-top:auto 把它推到和右栏同底 */}
          <div className="reader-tools" style={{ marginTop: 'auto', marginBottom: 0 }}>
            <button className="rt-btn on">阅读</button>
            <button className="rt-btn" onClick={() => selected ? requireAuth(() => toast('已开始生成摘要')) : toast('请先选择一篇文章')}>内容摘要</button>
            <button className="rt-btn" onClick={() => requireAuth(() => toast('☆ 已加入收藏'))}>☆ 收藏</button>
            <div className="rt-pager">
              <button onClick={() => setHeroIdx((prev: number) => (prev - 1 + topStories.length) % Math.max(topStories.length, 1))}>‹</button>
              <span>{Math.min(heroIdx + 1, topStories.length)} / {topStories.length || 0}</span>
              <button onClick={() => setHeroIdx((prev: number) => (prev + 1) % Math.max(topStories.length, 1))}>›</button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Hot list */}
          <div className="hot-list">
            <h4>热度排行</h4>
            <div className="hot-rows">
              {topHeat.map((a: Article, i: number) => (
                <div key={a.id} className={`hot-row ${selectedId === a.id ? 'active' : ''}`} onClick={() => pickArticle(a)}>
                  <div className={`no ${i < 3 ? 'hi' : ''}`}>{String(i + 1).padStart(2, '0')}</div>
                  <div>
                    <h5>{a.title.length > 42 ? a.title.slice(0, 42) + '...' : a.title}</h5>
                    <div className="m">热度 <b>{(a.importance_score * 10).toFixed(1)}/10</b></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>

      {/* ===== Category row ===== */}
      <div className="cat-row">
        <span className="lab">分类浏览</span>
        <button className={`cat ${!catFilter ? 'on' : ''}`} onClick={() => setCatFilter(null)}>全部</button>
        {cats.slice(0, 6).map(([key]: [string, number]) => (
          <button key={key} className={`cat ${catFilter === key ? 'on' : ''}`} onClick={() => setCatFilter(catFilter === key ? null : key)}>
            {CAT[key] || key}
          </button>
        ))}
      </div>

      <div className="searchbar">
        <span className="total"><b>{search.trim() || activeKw ? gridArticles.length : articleCount} 篇</b>文章 · {tab === 'daily' ? '今日' : tab === 'weekly' ? '本周' : '本月'}{activeKw ? ` · 关键词 ${activeKw}` : ''}</span>
        <div className="sbox">
          <span className="ic">⌕</span>
          <input placeholder="搜索文章..." value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer' }}>×</button>}
        </div>
      </div>

      {/* ===== Grid ===== */}
      <div className="grid">
        {gridArticles.map((a: Article) => (
          <article key={a.id} className={`card ${selectedId === a.id ? 'active' : ''}`} onClick={() => pickArticle(a)}>
            <div className="c-head"><span className="cat">{CAT[a.category] || a.category}</span><span className="src">{srcLabel(a.source_id).toUpperCase()}</span></div>
            <h4>{a.title.length > 60 ? a.title.slice(0, 60) + '...' : a.title}</h4>
            <div className="c-tags">{(a.tags || []).slice(0, 3).map(t => <span key={t}>{t}</span>)}</div>
            <div className="c-foot">
              <span>{timeAgo(a.published_at)}</span>
              <span className="heat"><span className="bar"><i style={{ width: `${Math.round(a.importance_score * 100)}%` }} /></span><b>{(a.importance_score * 10).toFixed(1)}</b></span>
            </div>
          </article>
        ))}
        {gridArticles.length === 0 && (
          <div style={{ gridColumn: '1 / -1', padding: '40px 0', textAlign: 'center', color: 'var(--muted)', fontFamily: 'var(--font-serif)', fontSize: 13 }}>
            暂无匹配内容
          </div>
        )}
      </div>
    </div>
  );
}

function ViewForYou(props: any) {
  const { fyHero, fyGrid, fyPicks, stats, allArticlesCount, insight, selected, pickArticle, toast } = props;
  const selectedId = selected?.id;
  if (!fyHero) {
    return (
      <div style={{ padding: 40, color: 'var(--muted)', fontFamily: 'var(--font-serif)' }}>
        数据加载中...
      </div>
    );
  }

  const topics = [
    { k: 'TOPIC A', title: 'Agent 自我验证', n: 14, u: '新增 / 昨日 22', t: 'Self-Verification · 14 条剪报' },
    { k: 'TOPIC B', title: 'Anthropic 动态', n: 9, u: '新增 / 昨日 12', t: 'Claude Design · Codex 桌面' },
    { k: 'TOPIC C', title: '开源 Infra', n: 6, u: '新增 / 昨日 8', t: 'vLLM · SGLang · 推理优化' },
    { k: 'TOPIC D', title: 'LLM 作为 OS', n: 3, u: '新增 / 昨日 5', t: 'Karpathy 视角 · Agent OS' },
  ];

  return (
    <div className="view view-foryou fade-in">
      <header className="fy-mast">
        <div className="left">
          <h1>为你<span className="amp">·</span>推荐</h1>
          <div className="sub">基于你的身份 <b>AI 产品经理 · 独立开发者</b> · 从今日 <b>{allArticlesCount} 篇</b> 聚合为 <b>{fyPicks.length} 条</b> 个性化信息 · 每日 09:00 更新</div>
        </div>
        <div className="right">
          <div className="num">{fyPicks.length}</div>
          <div className="lbl"><b>FOR YOU</b><span>TODAY / {Math.min(fyPicks.length, 12)} 未读</span></div>
        </div>
      </header>

      <section className="fy-identity-strip">
        <div className="role">
          <div className="av">PM</div>
          <div className="txt">
            <h3>AI 产品经理</h3>
            <div className="m">身份 · 6 标签 · 权重 73%</div>
          </div>
        </div>
        <div className="chips">
          {['AI Agent', 'AI 编程', '独立开发', 'LLM', 'Anthropic 动态', 'RAG'].map((c, i) => (
            <span key={c} className={`chip2 ${i < 4 ? 'on' : ''}`}>{c} <span className="w">w .{(40 - i * 6).toString().padStart(2, '0')}</span></span>
          ))}
        </div>
        <button className="adj" onClick={() => toast('打开兴趣调整面板（示意）')}>调整兴趣 ⌥</button>
      </section>

      <div className="fy-ctrl">
        <div className="seg">
          <button className="on">全部</button>
          <button>深度长读</button>
          <button>新闻速报</button>
          <button>论文 · 前沿</button>
        </div>
        <div className="sort">
          <span>排序</span>
          <button className="s on">匹配度</button>
          <button className="s">时间</button>
          <button className="s">热度</button>
        </div>
      </div>

      <article className={`fy-hero card ${selectedId === fyHero.id ? 'active' : ''}`} onClick={() => pickArticle(fyHero)}>
        <div className="hl">
          <div className="meta">
            <span className="cat">{CAT[fyHero.category] || fyHero.category}</span>
            <span className="src">{srcLabel(fyHero.source_id).toUpperCase()} · {timeAgo(fyHero.published_at)}</span>
          </div>
          <h2>{fyHero.title}</h2>
          {(fyHero as any).description && (fyHero as any).description !== fyHero.title && (
            <p className="lede">{(fyHero as any).description}</p>
          )}
          <div className="c-tags">{(fyHero.tags || []).slice(0, 4).map((t: string) => <span key={t}>{t}</span>)}</div>
          <div className="foot">
            <span>{timeAgo(fyHero.published_at)} · 1 篇</span>
            <span className="heat"><span className="bar"><i style={{ width: `${Math.round(fyHero.importance_score * 100)}%` }} /></span><b>{(fyHero.importance_score * 10).toFixed(1)}</b></span>
          </div>
        </div>
        <aside className="hr">
          <div className="why-h">为什么推给你 · WHY THIS</div>
          <div className="why-t">「这条信息命中你的「{(fyHero.tags || []).slice(0, 3).join(' × ') || 'AI Agent'}」高权重兴趣，并登上今日 Top。」</div>
          <div className="why-list">
            <div className="r"><span className="k">IDENTITY</span><span className="v">{(fyHero.tags || []).slice(0, 2).join(' · ') || 'AI'}</span><span className="sc">+3.1</span></div>
            <div className="r"><span className="k">BOOKMARK</span><span className="v">同主题 +3 条</span><span className="sc">+1.8</span></div>
            <div className="r"><span className="k">SOURCE</span><span className="v">{srcLabel(fyHero.source_id)}</span><span className="sc">+1.2</span></div>
            <div className="r"><span className="k">EVENT IMP</span><span className="v">事件重要度 {(fyHero.importance_score * 10).toFixed(1)} / 10</span><span className="sc">+{(fyHero.importance_score * 2).toFixed(1)}</span></div>
          </div>
          <div className="bar-row">
            <span className="lbl">MATCH</span>
            <span className="bar"><i style={{ width: `${Math.round(fyHero.importance_score * 100)}%` }} /></span>
            <span className="sc">{(fyHero.importance_score * 10).toFixed(1)}</span>
          </div>
        </aside>
      </article>

      {/* Topics */}
      <div className="fy-sh">
        <div><h3>你关注的主题</h3><span className="sub">TOPICS · 6 ACTIVE</span></div>
        <span className="aside">今日相关 <b>+{fyPicks.length}</b> 条</span>
      </div>
      <div className="fy-topics">
        {topics.map(t => (
          <div key={t.k} className="topic" onClick={() => toast('展开主题：' + t.title)}>
            <div className="k">{t.k}</div>
            <h5>{t.title}</h5>
            <div className="c"><span className="n">{t.n}</span><span className="u">{t.u}</span></div>
            <div className="t">{t.t}</div>
          </div>
        ))}
      </div>

      {/* Picks grid */}
      <div className="fy-sh">
        <div><h3>今日精选 <span style={{ color: 'var(--coral)', fontWeight: 900 }}>{fyGrid.length}</span></h3><span className="sub">TOP PICKS · 基于你的 6 个主题</span></div>
        <span className="aside">匹配度均 <b>≥ 7.5</b></span>
      </div>
      <div className="fy-grid2">
        {fyGrid.map((a: Article, i: number) => (
          <article key={a.id} className={`card fy-rec ${selectedId === a.id ? 'active' : ''}`} onClick={() => pickArticle(a)}>
            <div className="rk">{String(i + 2).padStart(2, '0')}</div>
            <div className="c-head"><span className="cat">{CAT[a.category] || a.category}</span><span className="src">{srcLabel(a.source_id)} · {timeAgo(a.published_at)}</span></div>
            <h4>{a.title.length > 46 ? a.title.slice(0, 46) + '...' : a.title}</h4>
            <div className="c-tags">{(a.tags || []).slice(0, 2).map(t => <span key={t}>{t}</span>)}</div>
            <p className="fy-why2"><b>为什么：</b>命中 <b>{(a.tags || [])[0] || 'AI'}</b> · 重要度 {(a.importance_score * 10).toFixed(1)}。</p>
            <div className="c-foot"><span>Heat {(a.importance_score * 10).toFixed(1)}</span><span className="match">匹配 <b>{(a.importance_score * 10).toFixed(1)}</b></span></div>
          </article>
        ))}
      </div>

      {/* Insight */}
      <section className="fy-insight-block">
        <h4>AI 每日洞察 · 为你定制</h4>
        <p>{insight || '今日你的推荐集中体现两条暗线：Agent 编排工具链正在收敛出可复用模式；推理基础设施的商业化持续加固。'}</p>
        <div className="bar2">
          <div className="it"><div className="n">{fyPicks.length}</div><div className="k">TODAY / PICKS</div></div>
          <div className="it"><div className="n">{Math.min(fyPicks.length, 12)}</div><div className="k">UNREAD</div></div>
          <div className="it"><div className="n">6</div><div className="k">TOPICS ACTIVE</div></div>
          <div className="it"><div className="n">73%</div><div className="k">MATCH AVG</div></div>
        </div>
      </section>

      {/* Formula footer */}
      <div className="fy-fn">
        <div className="eq">推荐评分 = <b>命中兴趣 × 0.4</b> + <b>订阅信任度 × 0.3</b> + <b>事件重要度 × 0.2</b> + <b>时效衰减 × 0.1</b></div>
        <div className="acts">
          <button className="primary" onClick={() => toast('加载更多为你推荐')}>加载更多</button>
          <button onClick={() => toast('导出简报（示意）')}>导出为简报</button>
        </div>
      </div>
    </div>
  );
}

function DetailArticle(props: any) {
  const { a, detail, loading, showSummary, summaryText, summaryLoading, translatedText, translateLoading, onClose, onSummary, onTranslate, onAddWorkspace, onOpen } = props;

  const content = detail?.content || '';
  const cjk = (content.match(/[\u4e00-\u9fff]/g) || []).length;
  const looksChinese = content.length > 0 && cjk / content.length > 0.2;
  const canTranslate = content.length > 0 && !looksChinese;

  return (
    <>
      <div className="d-head">
        <div className="d-source">
          <span className="tag">{CAT[a.category] || a.category}</span>
          <span className="media">{srcLabel(a.source_id).toUpperCase()}</span>
        </div>
        <button className="d-back" onClick={onClose}>← 返回目录</button>
      </div>
      <h3 className="d-title">{a.title}</h3>
      <div className="d-meta">
        {a.published_at && <span>{new Date(a.published_at).toLocaleString('zh-CN')}</span>}
        <span className="bar"><i style={{ width: `${Math.round(a.importance_score * 100)}%` }} /></span>
        <span className="heat">{(a.importance_score * 10).toFixed(1)}</span>
      </div>

      <div className="d-actions">
        <button className="a" onClick={onOpen}>跳转原文</button>
        <button className="a ghost" onClick={onAddWorkspace}>＋ 信息处理</button>
        {canTranslate && (
          <button className="a ghost" onClick={onTranslate} style={{ borderColor: 'var(--coral)', color: translatedText ? '#fff' : 'var(--coral)', background: translatedText ? 'var(--coral)' : 'var(--bg-card)' }}>
            {translateLoading ? '翻译中...' : translatedText ? '已翻译' : '翻译为中文'}
          </button>
        )}
        <button className="a ghost" onClick={onSummary}>
          {summaryLoading ? '摘要中...' : showSummary && summaryText ? '已摘要' : 'AI 摘要'}
        </button>
      </div>

      {a.tags && a.tags.length > 0 && (
        <div className="d-tags">{a.tags.slice(0, 8).map((t: string) => <span key={t}>{t}</span>)}</div>
      )}

      {showSummary && (summaryText || summaryLoading) && (
        <div className="d-summary">
          <div className="tit">AI 内容摘要</div>
          {summaryLoading && !summaryText ? '正在生成摘要...' : summaryText}
        </div>
      )}

      {translatedText && (
        <div className="d-trans">
          <div className="tit">中文翻译</div>
          <div className="d-content">
            {(translatedText as string).split('\n').filter((l: string) => l.trim()).map((p: string, i: number) => <p key={i}>{p.trim()}</p>)}
          </div>
        </div>
      )}

      <div className="d-section-h">正文</div>
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[...Array(6)].map((_, i) => (
            <div key={i} style={{ height: 12, background: 'var(--line)', width: i === 5 ? '60%' : '100%', opacity: 0.5 }} />
          ))}
        </div>
      ) : content ? (
        <div className="d-content">
          {content.split('\n').filter((l: string) => l.trim()).slice(0, 50).map((p: string, i: number) => <p key={i}>{p.trim()}</p>)}
        </div>
      ) : (
        <p className="d-one">{a.title}</p>
      )}

      <div className="d-section-h">相关标签</div>
      <div className="d-tags">{(a.tags || []).slice(0, 10).map((t: string) => <span key={t}>{t}</span>)}</div>
    </>
  );
}

function DetailBriefing(props: any) {
  const { tab, briefing, articles, onPick } = props;

  return (
    <>
      <div className="d-head">
        <div className="d-source">
          <span className="tag" style={{ background: 'var(--ink-dark)' }}>DAILY</span>
          <span className="media">
            {tab === 'daily' ? 'AI 日报' : tab === 'weekly' ? '本周要闻' : '本月要闻'}
          </span>
        </div>
        <span className="d-back" style={{ cursor: 'default' }}>{briefing?.date || dateRange(tab).since}</span>
      </div>

      {briefing?.summary && tab === 'daily' && (
        <div className="d-summary">
          <div className="tit">综合判断</div>
          「{briefing.summary}」
        </div>
      )}

      {tab === 'daily' && briefing?.sections?.length > 0 ? (
        <div>
          {briefing.sections.map((sec: any, i: number) => (
            <div key={i} style={{ padding: '12px 0', borderBottom: i < briefing.sections.length - 1 ? '1px solid var(--line)' : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, fontSize: 17, color: i < 3 ? 'var(--coral)' : 'var(--ink)' }}>{String(i + 1).padStart(2, '0')}</span>
                <span style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: 14 }}>{sec.title || sec.category}</span>
                {sec.article_count && <span style={{ fontSize: 10, color: 'var(--muted)', fontFamily: 'var(--font-jb)' }}>{sec.article_count}篇</span>}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', lineHeight: 1.8, margin: '0 0 6px 28px' }}>{sec.content}</p>
              {sec.articles?.length > 0 && (
                <div style={{ marginLeft: 28, marginTop: 4 }}>
                  {sec.articles.slice(0, 5).map((art: any) => (
                    <div key={art.id} onClick={() => onPick(art)} style={{ padding: '4px 0', fontSize: 12, cursor: 'pointer', color: 'var(--ink)', lineHeight: 1.5 }}>
                      · {art.title?.length > 44 ? art.title.slice(0, 44) + '…' : art.title}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : articles.length > 0 ? (
        <div className="d-srclist">
          {articles.slice(0, 12).map((a: Article, i: number) => (
            <div key={a.id} className="s" onClick={() => onPick(a)}>
              <div className="ttl"><span style={{ color: i < 3 ? 'var(--coral)' : 'var(--ink)', marginRight: 6 }}>{String(i + 1).padStart(2, '0')}</span>{a.title.length > 42 ? a.title.slice(0, 42) + '...' : a.title}</div>
              <div className="by">{srcLabel(a.source_id)} · {(a.importance_score * 10).toFixed(1)}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="d-one" style={{ color: 'var(--muted)' }}>暂无数据，等待采集...</p>
      )}
    </>
  );
}
