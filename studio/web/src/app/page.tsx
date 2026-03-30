'use client';
import { useEffect, useState, useRef } from 'react';
import { api } from '@/lib/api';
import { useTheme } from '@/lib/theme';

// ============ Types ============
interface Article {
  id: string; title: string; url: string; source_id: string;
  category: string; tags: string[]; importance_score: number;
  content_signal?: number; published_at: string | null;
  author?: string;
}
interface Stats { total: number; today: number; categories: Record<string, number>; }
interface Workspace {
  id: string; name: string;
  cards: { id: string; type: string; article?: { title?: string }; categoryLabel?: string; label?: string; x: number; y: number }[];
}

const CAT_LABELS: Record<string, string> = {
  paper: '论文', model_release: '模型发布', open_source: '开源项目',
  funding: '融资动态', product_launch: '产品发布', opinion: '观点洞察',
  industry_report: '行业报告', tutorial: '教程资源', policy: '政策法规',
  market_data: '市场数据', api_update: 'API 更新', tool_review: '工具测评',
};
const CAT_ICONS: Record<string, string> = {
  paper: '📄', model_release: '🤖', open_source: '💻',
  funding: '💰', product_launch: '🚀', opinion: '💡',
  industry_report: '📊', tutorial: '📚', policy: '⚖️',
  market_data: '📈', api_update: '🔌', tool_review: '🔧',
};

function CategoryIcon({ category, size = 44 }: { category: string; size?: number }) {
  const color = CAT_COLORS[category] || '#3478f6';
  const r = size * 0.22;
  const icons: Record<string, React.ReactNode> = {
    paper: <><rect x="13" y="8" width="18" height="24" rx="2" fill="#fff" stroke={color} strokeWidth="1.5"/><line x1="16" y1="14" x2="28" y2="14" stroke={color} strokeWidth="1.2" opacity="0.5"/><line x1="16" y1="18" x2="26" y2="18" stroke={color} strokeWidth="1.2" opacity="0.5"/><line x1="16" y1="22" x2="24" y2="22" stroke={color} strokeWidth="1.2" opacity="0.5"/><path d="M13 10V8h4l-4 4V10z" fill={color} opacity="0.2"/></>,
    model_release: <><circle cx="22" cy="20" r="9" fill="#fff" stroke={color} strokeWidth="1.5"/><circle cx="22" cy="20" r="4" fill={color} opacity="0.3"/><circle cx="22" cy="20" r="1.5" fill={color}/><path d="M22 11v3M22 26v3M13 20h3M28 20h3" stroke={color} strokeWidth="1.2"/></>,
    open_source: <><path d="M22 10l10 8-4 12H16L12 18z" fill="#fff" stroke={color} strokeWidth="1.5" strokeLinejoin="round"/><circle cx="22" cy="19" r="3.5" fill={color} opacity="0.25"/><path d="M22 15.5v-3M18.5 19H14M25.5 19H30" stroke={color} strokeWidth="1" opacity="0.5"/></>,
    funding: <><ellipse cx="22" cy="24" rx="9" ry="5" fill="#fff" stroke={color} strokeWidth="1.5"/><ellipse cx="22" cy="20" rx="9" ry="5" fill="#fff" stroke={color} strokeWidth="1.5"/><ellipse cx="22" cy="16" rx="9" ry="5" fill="#fff" stroke={color} strokeWidth="1.5"/><ellipse cx="22" cy="16" rx="9" ry="5" fill={color} opacity="0.15"/><text x="22" y="19" textAnchor="middle" fill={color} fontSize="8" fontWeight="700">$</text></>,
    product_launch: <><path d="M22 8l3 6h-6l3-6z" fill={color} opacity="0.3"/><rect x="18" y="14" width="8" height="16" rx="3" fill="#fff" stroke={color} strokeWidth="1.5"/><circle cx="22" cy="26" r="1.5" fill={color} opacity="0.4"/><path d="M20 14l2-6 2 6" fill={color} opacity="0.15"/></>,
    opinion: <><circle cx="22" cy="18" r="9" fill="#fff" stroke={color} strokeWidth="1.5"/><circle cx="22" cy="18" r="5" fill={color} opacity="0.15"/><path d="M22 13v5l3.5 3.5" stroke={color} strokeWidth="1.5" strokeLinecap="round"/><circle cx="22" cy="30" r="1.5" fill={color} opacity="0.4"/></>,
    industry_report: <><rect x="12" y="10" width="20" height="20" rx="3" fill="#fff" stroke={color} strokeWidth="1.5"/><rect x="15" y="20" width="3" height="7" rx="1" fill={color} opacity="0.6"/><rect x="20" y="16" width="3" height="11" rx="1" fill={color} opacity="0.4"/><rect x="25" y="13" width="3" height="14" rx="1" fill={color} opacity="0.7"/></>,
    tutorial: <><rect x="11" y="10" width="22" height="18" rx="2" fill="#fff" stroke={color} strokeWidth="1.5"/><rect x="11" y="10" width="7" height="18" rx="2" fill={color} opacity="0.15"/><line x1="21" y1="15" x2="29" y2="15" stroke={color} strokeWidth="1" opacity="0.4"/><line x1="21" y1="19" x2="28" y2="19" stroke={color} strokeWidth="1" opacity="0.4"/><line x1="21" y1="23" x2="26" y2="23" stroke={color} strokeWidth="1" opacity="0.4"/></>,
    policy: <><path d="M22 8l10 5v8c0 5-4 8-10 11-6-3-10-6-10-11v-8l10-5z" fill="#fff" stroke={color} strokeWidth="1.5" strokeLinejoin="round"/><path d="M22 12l6 3v5c0 3-2.5 5-6 7-3.5-2-6-4-6-7v-5l6-3z" fill={color} opacity="0.12"/><path d="M19 19l2 2 4-4" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
    market_data: <><rect x="12" y="10" width="20" height="20" rx="3" fill="#fff" stroke={color} strokeWidth="1.5"/><polyline points="15,25 19,20 23,22 29,14" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="29" cy="14" r="1.5" fill={color}/></>,
    api_update: <><rect x="12" y="12" width="20" height="16" rx="3" fill="#fff" stroke={color} strokeWidth="1.5"/><text x="22" y="23" textAnchor="middle" fill={color} fontSize="7" fontWeight="700" fontFamily="monospace">&lt;/&gt;</text><circle cx="16" cy="16" r="1" fill={color} opacity="0.5"/><circle cx="19" cy="16" r="1" fill={color} opacity="0.3"/></>,
    tool_review: <><circle cx="22" cy="20" r="10" fill="#fff" stroke={color} strokeWidth="1.5"/><path d="M18 20a4 4 0 0 1 8 0" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round"/><circle cx="22" cy="20" r="1.5" fill={color}/><line x1="22" y1="20" x2="25" y2="16" stroke={color} strokeWidth="1.5" strokeLinecap="round"/><line x1="15" y1="26" x2="29" y2="26" stroke={color} strokeWidth="1" opacity="0.3"/></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 44 40" fill="none" style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.08))' }}>
      <defs>
        <linearGradient id={`cg-${category}`} x1="0" y1="0" x2={size} y2={size} gradientUnits="userSpaceOnUse">
          <stop stopColor={color} stopOpacity="0.08"/>
          <stop offset="1" stopColor={color} stopOpacity="0.18"/>
        </linearGradient>
      </defs>
      <rect width="44" height="40" rx={r} fill={`url(#cg-${category})`}/>
      {icons[category] || <text x="22" y="25" textAnchor="middle" fontSize="18">📰</text>}
    </svg>
  );
}
const CAT_COLORS: Record<string, string> = {
  paper: '#8b5cf6', model_release: '#ef4444', open_source: '#10b981',
  funding: '#f59e0b', product_launch: '#3b82f6', opinion: '#6366f1',
  industry_report: '#0ea5e9', tutorial: '#14b8a6', policy: '#64748b',
  market_data: '#f97316', api_update: '#8b5cf6', tool_review: '#ec4899',
};

type Tab = 'dashboard' | 'workspace' | 'knowledge';

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  return Math.floor(diff / 86400) + '天前';
}

function srcLabel(id: string) { return id.replace(/^[GC]-/, '').replace(/-/g, ' '); }

function mdToHtml(md: string): string {
  let html = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => `<pre><code>${code.trim()}</code></pre>`);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  html = html.replace(/^#{6}\s+(.+)$/gm, '<h6>$1</h6>');
  html = html.replace(/^#{5}\s+(.+)$/gm, '<h5>$1</h5>');
  html = html.replace(/^#{4}\s+(.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^#{3}\s+(.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^#{2}\s+(.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^#{1}\s+(.+)$/gm, '<h1>$1</h1>');
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/^---$/gm, '<hr>');
  html = html.replace(/^[\-\*]\s+(.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`);
  html = html.replace(/^>\s+(.+)$/gm, '<blockquote>$1</blockquote>');
  html = html.split(/\n{2,}/).map(block => {
    block = block.trim();
    if (!block) return '';
    if (/^<(h[1-6]|ul|ol|pre|blockquote|hr|img)/i.test(block)) return block;
    return `<p>${block.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
  return html;
}

// ============ ROOT ============
export default function HomePage() {
  const { theme, toggleTheme } = useTheme();
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('forge_tab') as Tab | null;
      if (saved && ['dashboard', 'workspace', 'knowledge'].includes(saved)) {
        localStorage.removeItem('forge_tab');
        return saved;
      }
    }
    return 'dashboard';
  });
  const [stats, setStats] = useState<Stats | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [dailyData, setDailyData] = useState<{ time: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);

  const [feedPage, setFeedPage] = useState(1);
  const [feedTotal, setFeedTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDate, setSelectedDate] = useState(''); // '' = all, 'YYYY-MM-DD' = specific day

  const fetchData = (date?: string) => {
    const dateToUse = date !== undefined ? date : selectedDate;
    const feedParams: Record<string, string> = { limit: '50', page: '1' };
    if (dateToUse) {
      feedParams.since = dateToUse + 'T00:00:00';
      // Add until for next day to get only that day's articles
      const nextDay = new Date(dateToUse);
      nextDay.setDate(nextDay.getDate() + 1);
      feedParams.until = nextDay.toISOString().slice(0, 10) + 'T00:00:00';
    }
    Promise.all([
      api.getStats().catch(() => null),
      api.getFeed(feedParams).catch(() => ({ items: [], total: 0 })),
      api.getDailyStats(30).catch(() => []),
    ]).then(([s, feed, daily]) => {
      if (s) setStats(s);
      const items = feed.items || [];
      const uniqueItems: Article[] = [];
      const seenIds = new Set<string>();
      for (const a of items) {
        if (!seenIds.has(a.id)) { seenIds.add(a.id); uniqueItems.push(a); }
      }
      setArticles(uniqueItems);
      setFeedTotal(feed.total || 0);
      setFeedPage(1);
      if (Array.isArray(daily)) {
        setDailyData(daily.map((d: { date: string; count: number }) => ({ time: d.date, value: d.count })));
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  const handleDateChange = (date: string) => {
    setSelectedDate(date);
    setLoading(true);
    fetchData(date);
  };

  const loadMore = () => {
    if (loadingMore || articles.length >= feedTotal) return;
    setLoadingMore(true);
    const nextPage = feedPage + 1;
    const feedParams: Record<string, string> = { limit: '50', page: String(nextPage) };
    if (selectedDate) {
      feedParams.since = selectedDate + 'T00:00:00';
      const nextDay = new Date(selectedDate);
      nextDay.setDate(nextDay.getDate() + 1);
      feedParams.until = nextDay.toISOString().slice(0, 10) + 'T00:00:00';
    }
    api.getFeed(feedParams).then(feed => {
      setArticles(prev => {
        const existingIds = new Set(prev.map(a => a.id));
        const newItems = (feed.items || []).filter((a: Article) => !existingIds.has(a.id));
        return [...prev, ...newItems];
      });
      setFeedPage(nextPage);
      setFeedTotal(feed.total || feedTotal);
    }).catch(() => {}).finally(() => setLoadingMore(false));
  };

  useEffect(() => {
    const timeout = setTimeout(() => setLoading(false), 8000);
    fetchData('');
    const interval = setInterval(() => fetchData(), 60000);
    return () => { clearTimeout(timeout); clearInterval(interval); };
  }, []);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'dashboard', label: '全球AI动态' },
    { id: 'workspace', label: '工作区' },
    { id: 'knowledge', label: '知识库' },
  ];

  return (
    <div className="h-screen flex flex-col bg-[#f5f6fa] dark:bg-[#0c0c14]" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif" }}>

      {/* ===== Top Bar ===== */}
      <header className="shrink-0 h-[60px] bg-white dark:bg-[#12121c] border-b border-[#ececf0] dark:border-[#1e1e2e] flex items-center px-6 gap-6 z-10">
        <span className="flex items-center gap-2 whitespace-nowrap">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="8" fill="url(#forge-g)" />
            <path d="M9 23V9h10v3.5H13v3h5v3h-5v4.5H9z" fill="#fff" fillOpacity="0.95" />
            <path d="M20 13l3-1.5v10L20 23v-10z" fill="#fff" fillOpacity="0.6" />
            <defs><linearGradient id="forge-g" x1="0" y1="0" x2="32" y2="32"><stop stopColor="#3478f6"/><stop offset="1" stopColor="#8b5cf6"/></linearGradient></defs>
          </svg>
          <span className="text-[20px] font-bold tracking-tight" style={{ background: 'linear-gradient(135deg, #3478f6, #8b5cf6)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>FORGE</span>
        </span>
        <nav className="flex items-center gap-1 ml-2">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-[13px] transition-colors ${
                tab === t.id ? 'bg-[#f0f1f5] dark:bg-[#1a1a28] text-[#1a1a2e] dark:text-white font-medium' : 'text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e]'
              }`}>{t.label}</button>
          ))}
        </nav>
        <div className="flex-1" />
        <div className="relative w-[200px]">
          <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#b0b0c0] dark:text-[#666]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input type="text" placeholder="搜索见解..."
            className="w-full pl-8 pr-3 py-1.5 bg-[#f5f6fa] dark:bg-[#0c0c14] rounded-lg text-[12px] text-[#1a1a2e] dark:text-white placeholder-[#b0b0c0] dark:placeholder-[#555] outline-none border border-transparent focus:border-[#d0d0e0]" />
        </div>
        <div className="flex items-center gap-2 ml-2">
          <button onClick={toggleTheme} title={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e] dark:hover:text-white hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] transition-colors">
            {theme === 'dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            )}
          </button>
          <button className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8c8ca1] dark:text-[#888] hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] transition-colors">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          </button>
          <button className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8c8ca1] dark:text-[#888] hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] transition-colors">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </button>
        </div>
      </header>

      {/* ===== Content ===== */}
      <main className="flex-1 overflow-y-auto">
        {tab === 'dashboard' && <DashboardView stats={stats} articles={articles} dailyData={dailyData} loading={loading} feedTotal={feedTotal} loadingMore={loadingMore} onLoadMore={loadMore} selectedDate={selectedDate} onDateChange={handleDateChange} />}
        {tab === 'workspace' && (() => { window.location.href = '/workspace'; return null; })()}
        {tab === 'knowledge' && <KnowledgeView />}
      </main>
    </div>
  );
}

// ============ HELPERS ============
function chunkArray<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result.length > 0 ? result : [[]];
}

// ============ ROTATING PANEL ============
function RotatingPanel({ title, pages, interval }: { title: string; pages: React.ReactNode[]; interval: number }) {
  const [idx, setIdx] = useState(0);
  const [fade, setFade] = useState(true);

  useEffect(() => {
    if (pages.length <= 1) return;
    const timer = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setIdx(prev => (prev + 1) % pages.length);
        setFade(true);
      }, 500);
    }, interval);
    return () => clearInterval(timer);
  }, [pages.length, interval]);

  return (
    <div className="bg-white dark:bg-[#12121c] rounded-2xl border border-[#ececf0] dark:border-[#1e1e2e] p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[13px] font-bold text-[#1a1a2e] dark:text-white">{title}</p>
        {pages.length > 1 && (
          <div className="flex gap-1">
            {pages.map((_, i) => (
              <div key={i} className={`w-1.5 h-1.5 rounded-full transition-colors ${i === idx ? 'bg-[#3478f6]' : 'bg-[#e4e6ee]'}`} />
            ))}
          </div>
        )}
      </div>
      <div className="relative overflow-hidden" style={{ perspective: '800px' }}>
        <div className="transition-all duration-700 ease-in-out"
          style={{
            transform: fade ? 'rotateX(0deg)' : 'rotateX(90deg)',
            transformOrigin: 'top center',
            opacity: fade ? 1 : 0,
          }}>
          {pages[idx]}
        </div>
      </div>
    </div>
  );
}

// ============ TRENDING CHART ============
function TrendingChart({ data }: { data: { time: string; value: number }[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);
  const seriesRef = useRef<any>(null);
  const [ready, setReady] = useState(false);

  // Dynamically import and create chart
  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;

    import('lightweight-charts').then((mod) => {
      if (cancelled || !containerRef.current) return;

      const chart = mod.createChart(containerRef.current, {
        height: containerRef.current.clientHeight || 200,
        autoSize: true,
        layout: {
          background: { type: mod.ColorType.Solid, color: 'transparent' },
          textColor: '#b0b0c0',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', system-ui, sans-serif",
          fontSize: 11,
        },
        grid: { vertLines: { visible: false }, horzLines: { color: '#f0f1f5', style: 0 } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.05 } },
        timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
        handleScroll: { mouseWheel: true, pressedMouseMove: true },
        handleScale: { mouseWheel: true, pinch: true },
        crosshair: {
          vertLine: { color: '#3478f620', width: 1, style: 0, labelBackgroundColor: '#3478f6' },
          horzLine: { color: '#3478f620', width: 1, style: 0, labelBackgroundColor: '#3478f6' },
        },
      });

      const series = chart.addSeries(mod.AreaSeries, {
        lineColor: '#3478f6', lineWidth: 2,
        topColor: 'rgba(52, 120, 246, 0.18)', bottomColor: 'rgba(52, 120, 246, 0.02)',
        crosshairMarkerRadius: 5, crosshairMarkerBorderColor: '#3478f6',
        crosshairMarkerBackgroundColor: '#fff', crosshairMarkerBorderWidth: 2,
      });

      chartRef.current = chart;
      seriesRef.current = series;
      setReady(true);

      // Remove logo
      setTimeout(() => containerRef.current?.querySelector('#tv-attr-logo')?.remove(), 200);
    });

    return () => {
      cancelled = true;
      if (chartRef.current) {
        try { chartRef.current.remove(); } catch {}
        chartRef.current = null;
        seriesRef.current = null;
      }
    };
  }, []);

  // Update data
  useEffect(() => {
    if (ready && seriesRef.current && data.length > 0) {
      try {
        seriesRef.current.setData(data);
        chartRef.current?.timeScale().fitContent();
      } catch {}
    }
  }, [data, ready]);

  return <div ref={containerRef} className="mt-2 flex-1" style={{ width: '100%', minHeight: 160 }} />;
}

// ============ DASHBOARD ============
function DashboardView({ stats, articles, dailyData, loading, feedTotal, loadingMore, onLoadMore, selectedDate, onDateChange }: { stats: Stats | null; articles: Article[]; dailyData: { time: string; value: number }[]; loading: boolean; feedTotal: number; loadingMore: boolean; onLoadMore: () => void; selectedDate: string; onDateChange: (date: string) => void }) {
  const todayCount = stats?.today || (dailyData.length > 0 ? dailyData[dailyData.length - 1].value : 0);

  const [dailyInsight, setDailyInsight] = useState('');
  useEffect(() => {
    api.getDailyInsight().then(d => {
      if (d.insight) setDailyInsight(d.insight);
    }).catch(() => {});
  }, []);

  const tagCount: Record<string, number> = {};
  articles.forEach(a => a.tags.forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; }));
  const trending = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 9);
  const insights = articles.filter(a => a.importance_score >= 0.5).slice(0, 6);

  const [trendFilter, setTrendFilter] = useState(0);
  const [selectedArticle, setSelectedArticle] = useState<any>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [translatedContent, setTranslatedContent] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const TREND_CAT_MAP: Record<number, string[]> = {
    0: [], // 全部
    1: ['model_release'], // 模型
    2: ['paper', 'open_source', 'api_update', 'tutorial'], // 技术
    3: ['product_launch', 'tool_review'], // 产品
    4: ['funding', 'industry_report', 'market_data', 'policy'], // 商业
    5: [], // 推特发言 - filter by X/Twitter source
  };
  const filteredArticles = trendFilter === 0
    ? articles
    : trendFilter === 5
    ? articles.filter(a => a.source_id.startsWith('G-X-') || a.source_id.startsWith('C-X-'))
    : articles.filter(a => TREND_CAT_MAP[trendFilter]?.includes(a.category));

  if (loading) return (
    <div className="flex flex-col items-center justify-center h-full gap-5">
      <svg width="56" height="48" viewBox="0 0 56 48" fill="none" className="animate-forge-anvil">
        <path d="M12 30h32l3 6H9z" fill="url(#al)" />
        <path d="M16 24h24a2 2 0 0 1 2 2v4H14v-4a2 2 0 0 1 2-2z" fill="url(#al)" />
        <path d="M6 28c0-2 3-4 8-4h2v4z" fill="#3478f6" opacity="0.6" />
        <rect x="18" y="36" width="20" height="4" rx="1" fill="#d0d5e0" />
        <defs><linearGradient id="al" x1="9" y1="24" x2="47" y2="36"><stop stopColor="#3478f6"/><stop offset="1" stopColor="#8b5cf6"/></linearGradient></defs>
      </svg>
      <p className="text-[13px] font-medium" style={{ background: 'linear-gradient(135deg, #3478f6, #8b5cf6)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
        正在锻造数据...
      </p>
    </div>
  );

  return (
    <div className="overflow-y-auto h-full p-6">
      {/* Row 1: Index Card + Right Panel */}
      <div className="flex gap-5 mb-6">
        {/* Index Card */}
        <div className="flex-1 min-w-0 bg-white dark:bg-[#12121c] rounded-2xl border border-[#ececf0] dark:border-[#1e1e2e] p-6 overflow-hidden flex flex-col">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h2 className="text-[26px] font-bold leading-tight"
                style={{ background: 'linear-gradient(135deg, #1a1a2e, #3478f6, #8b5cf6)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
                AI 行业热度指数
              </h2>
            </div>
            <div className="text-right">
              <p className="text-[40px] font-bold text-[#3478f6] leading-none tabular-nums">{todayCount}</p>
              <p className="text-[11px] text-[#b0b0c0] dark:text-[#666] mt-1">今日热点数量</p>
            </div>
          </div>
          <TrendingChart data={dailyData} />
        </div>

        {/* Right Panel */}
        <div className="w-[260px] shrink-0 flex flex-col gap-4">
          {/* AI 今日一句 */}
          <div className="rounded-2xl overflow-hidden p-5 relative flex flex-col items-center justify-center text-center animate-bg-shift min-h-[100px]">
            <div className="absolute inset-0 opacity-10">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="absolute w-1.5 h-1.5 bg-white dark:bg-[#12121c] rounded-full animate-float"
                  style={{ left: `${10 + i * 15}%`, top: `${20 + (i % 3) * 25}%`, animationDelay: `${i * 0.8}s` }} />
              ))}
            </div>
            <p className="relative text-[13px] text-white/90 leading-relaxed animate-text-shimmer bg-[length:200%_100%]"
              style={{ backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.9) 0%, rgba(200,220,255,1) 50%, rgba(255,255,255,0.9) 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
              {dailyInsight || '正在生成今日 AI 洞察...'}
            </p>
          </div>

          {/* Hot News - rotate every 10s */}
          <RotatingPanel title="AI 超级热门消息" interval={10000}
            pages={chunkArray(insights, 2).map((group, pi) => (
              <div key={pi} className="space-y-2.5">
                {group.map((a) => (
                  <div key={a.id} className="cursor-pointer hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] rounded-lg p-1 -m-1 transition-colors" onClick={() => {
                    setTranslatedContent(null); setTranslating(false); setArticleLoading(true);
                    api.getArticle(a.id).then(detail => { setSelectedArticle(detail); setArticleLoading(false); }).catch(() => setArticleLoading(false));
                  }}>
                    <p className="text-[12px] font-semibold text-[#e53e3e] mb-1 line-clamp-1">{a.title}</p>
                    <p className="text-[11px] text-[#8c8ca1] dark:text-[#888] leading-relaxed line-clamp-2">{srcLabel(a.source_id)}</p>
                  </div>
                ))}
              </div>
            ))}
          />

          {/* Keywords - rotate every 10s */}
          <RotatingPanel title="AI 超级关键词" interval={10000}
            pages={chunkArray(trending, 3).map((group, pi) => (
              <div key={pi} className="space-y-1.5">
                {group.map(([tag], i) => (
                  <div key={tag} className="flex items-center gap-2.5 py-2 px-2.5 bg-[#fafbfd] dark:bg-[#14141e] rounded-lg">
                    <span className="w-5 h-5 rounded-full border border-[#e4e6ee] flex items-center justify-center text-[9px] font-bold text-[#3478f6] bg-white dark:bg-[#12121c]">
                      {String(pi * 3 + i + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[12px] text-[#5a5a72] dark:text-[#aaa] flex-1"># {tag}</span>
                    <svg className="w-3.5 h-3.5 text-[#34c759]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  </div>
                ))}
              </div>
            ))}
          />
        </div>
      </div>

      {/* Articles - full width */}
      <div className="flex items-center gap-2 mb-3">
        <h3 className="text-[18px] font-semibold text-[#1a1a2e] dark:text-white">最新趋势动态</h3>
        <span className="text-[12px] text-[#b0b0c0] dark:text-[#666]">{feedTotal} 条</span>
      </div>
      {/* Date chips + Category filter in one row */}
      <div className="flex items-center justify-between gap-4 mb-4">
        {/* Left: date chips - compact single-line */}
        <div className="flex gap-1.5 overflow-x-auto shrink-0">
          <button onClick={() => onDateChange('')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] transition-all shrink-0 ${
              !selectedDate ? 'bg-[#3478f6] text-white shadow-sm' : 'bg-white dark:bg-[#12121c] border border-[#ececf0] dark:border-[#1e1e2e] text-[#5a5a72] dark:text-[#aaa] hover:border-[#3478f6] hover:text-[#3478f6]'
            }`}>
            <span className="font-medium">全部</span>
            <span className={`font-semibold ${!selectedDate ? 'text-white' : 'text-[#1a1a2e] dark:text-white'}`}>
              {dailyData.slice(-7).reduce((s, d) => s + d.value, 0)}
            </span>
          </button>
          {dailyData.slice(-7).map(d => {
            const isSelected = selectedDate === d.time;
            const dayLabel = new Date(d.time + 'T00:00:00').toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
            return (
              <button key={d.time} onClick={() => onDateChange(isSelected ? '' : d.time)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] transition-all shrink-0 ${
                  isSelected ? 'bg-[#3478f6] text-white shadow-sm' : 'bg-white dark:bg-[#12121c] border border-[#ececf0] dark:border-[#1e1e2e] text-[#5a5a72] dark:text-[#aaa] hover:border-[#3478f6] hover:text-[#3478f6]'
                }`}>
                <span className="font-medium">{dayLabel}</span>
                <span className={`font-semibold ${isSelected ? 'text-white' : 'text-[#1a1a2e] dark:text-white'}`}>{d.value}</span>
              </button>
            );
          })}
        </div>
        {/* Right: category filter */}
        <div className="flex items-center gap-1 shrink-0">
          {['全部', '模型', '技术', '产品', '商业', '推特发言'].map((label, i) => (
            <button key={label} onClick={() => setTrendFilter(i)}
              className={`px-3 py-1.5 rounded-lg text-[12px] transition-colors ${
                trendFilter === i ? 'bg-[#3478f6] text-white font-medium' : 'text-[#8c8ca1] dark:text-[#888] hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28]'
              }`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="space-y-3 pb-6">
        {filteredArticles.map(a => (
          <div key={a.id} onClick={() => {
            setArticleLoading(true);
            setTranslatedContent(null); setTranslating(false);
            api.getArticle(a.id).then(detail => { setSelectedArticle(detail); setArticleLoading(false); }).catch(() => setArticleLoading(false));
          }}
            className="flex gap-4 bg-white dark:bg-[#12121c] rounded-2xl border border-[#ececf0] dark:border-[#1e1e2e] px-5 py-4 hover:shadow-md hover:border-[#dcdce4] transition-all group cursor-pointer">
            <div className="shrink-0 mt-0.5">
              <CategoryIcon category={a.category} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-medium px-2 py-[2px] rounded-full"
                  style={{ color: CAT_COLORS[a.category] || '#3478f6', background: (CAT_COLORS[a.category] || '#3478f6') + '15' }}>
                  {CAT_LABELS[a.category] || a.category}
                </span>
                <span className="text-[10px] text-[#b0b0c0] dark:text-[#666]">{timeAgo(a.published_at)}</span>
                {a.importance_score >= 0.6 && (
                  <span className="text-[10px] font-medium px-1.5 py-[1px] rounded-full bg-[#ef4444]/10 text-[#ef4444]">🔥 热门</span>
                )}
              </div>
              <h4 className="text-[14px] font-medium text-[#1a1a2e] dark:text-white leading-snug line-clamp-2 group-hover:text-[#3478f6] transition-colors mb-1.5">
                {a.title}
              </h4>
              <div className="flex items-center gap-2 text-[11px] text-[#8c8ca1] dark:text-[#888] mb-1.5">
                <span>{srcLabel(a.source_id)}</span>
                {a.author && <><span className="text-[#d4d4d8]">·</span><span>{a.author}</span></>}
                <span className="text-[#d4d4d8]">·</span>
                <span>重要性 {a.importance_score.toFixed(2)}</span>
                {a.content_signal != null && <><span className="text-[#d4d4d8]">·</span><span>信号 {a.content_signal.toFixed(2)}</span></>}
              </div>
              {a.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {a.tags.slice(0, 5).map(t => (
                    <span key={t} className="text-[10px] px-2 py-[2px] rounded-full bg-[#f0f1f5] dark:bg-[#1a1a28] text-[#666]">{t}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {articles.length < feedTotal && (
          <button onClick={onLoadMore} disabled={loadingMore}
            className="w-full py-3 rounded-xl text-[13px] font-medium text-[#3478f6] bg-[#3478f608] border border-[#3478f620] hover:bg-[#3478f615] transition-colors disabled:opacity-50">
            {loadingMore ? '加载中...' : `加载更多（已显示 ${filteredArticles.length} / ${feedTotal} 条）`}
          </button>
        )}
        {articles.length > 0 && articles.length >= feedTotal && (
          <p className="text-center text-[12px] text-[#b0b0c0] dark:text-[#666] py-3">已显示全部 {feedTotal} 条新闻</p>
        )}
      </div>

      {/* Article Detail Modal */}
      {selectedArticle && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) setSelectedArticle(null); }}>
          <div className="bg-white dark:bg-[#12121c] rounded-2xl max-w-[760px] w-full max-h-[85vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white dark:bg-[#12121c] border-b border-[#ececf0] dark:border-[#1e1e2e] px-8 py-5 flex items-start justify-between z-10">
              <div className="flex-1 min-w-0 pr-4">
                <h2 className="text-[20px] font-semibold text-[#1a1a2e] dark:text-white leading-snug mb-3">{selectedArticle.title}</h2>
                <div className="flex items-center gap-3 flex-wrap text-[12px] text-[#8c8ca1] dark:text-[#888]">
                  <span className="text-[11px] font-medium px-2 py-[2px] rounded-full"
                    style={{ color: CAT_COLORS[selectedArticle.category] || '#3478f6', background: (CAT_COLORS[selectedArticle.category] || '#3478f6') + '15' }}>
                    {CAT_LABELS[selectedArticle.category] || selectedArticle.category}
                  </span>
                  <span>{srcLabel(selectedArticle.source_id)}</span>
                  {selectedArticle.author && <span>{selectedArticle.author}</span>}
                  {selectedArticle.language && <span>{selectedArticle.language === 'en' ? '英文' : selectedArticle.language === 'zh' ? '中文' : selectedArticle.language}</span>}
                  {selectedArticle.published_at && <span>{new Date(selectedArticle.published_at).toLocaleString('zh-CN')}</span>}
                </div>
                <div className="flex items-center gap-3 flex-wrap text-[12px] text-[#8c8ca1] dark:text-[#888] mt-1.5">
                  <span>重要性 {selectedArticle.importance_score?.toFixed(2)}</span>
                  {selectedArticle.content_signal != null && <span>内容信号 {selectedArticle.content_signal?.toFixed(2)}</span>}
                  {selectedArticle.collected_at && <span>采集于 {new Date(selectedArticle.collected_at).toLocaleString('zh-CN')}</span>}
                  {selectedArticle.tagged_at && <span>标签于 {new Date(selectedArticle.tagged_at).toLocaleString('zh-CN')}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 mt-1">
                {selectedArticle.content && (selectedArticle.content.replace(/[^a-zA-Z]/g, '').length > selectedArticle.content.length * 0.3) && (
                  <button onClick={async () => {
                    if (translatedContent) { setTranslatedContent(null); return; }
                    setTranslating(true); setTranslatedContent('');
                    try {
                      const res = await api.translate(selectedArticle.content);
                      const reader = res.body?.getReader();
                      const decoder = new TextDecoder();
                      let buf = '';
                      while (reader) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        const chunk = decoder.decode(value);
                        for (const line of chunk.split('\n')) {
                          if (line.startsWith('data: ')) {
                            try {
                              const d = JSON.parse(line.slice(6));
                              if (d.text) { buf += d.text; setTranslatedContent(buf); }
                            } catch {}
                          }
                        }
                      }
                    } catch {} finally { setTranslating(false); }
                  }}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${translatedContent ? 'bg-[#3478f6] text-white' : 'bg-[#f0f1f5] dark:bg-[#1a1a28] text-[#555] hover:bg-[#e4e6ee] dark:hover:bg-[#24243a]'}`}>
                    {translating ? '翻译中...' : translatedContent ? '查看原文' : '翻译为中文'}
                  </button>
                )}
                <button onClick={() => setSelectedArticle(null)} className="text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e] text-[22px] leading-none">&times;</button>
              </div>
            </div>
            <div className="px-8 py-6">
              {selectedArticle.tags?.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-5">
                  {selectedArticle.tags.map((t: string) => (
                    <span key={t} className="text-[11px] px-2.5 py-1 rounded-full bg-[#f0f1f5] dark:bg-[#1a1a28] text-[#555]">{t}</span>
                  ))}
                </div>
              )}
              <div className="text-[15px] leading-[1.9] text-[#333]">
                {(() => {
                  const text = translatedContent || selectedArticle.content || '暂无正文';
                  const hasHtml = /<(p|h[1-6]|ul|ol|blockquote|pre|table)\b/i.test(text);
                  const proseClass = "prose prose-sm max-w-none [&_p]:mb-4 [&_p]:text-[15px] [&_p]:leading-[1.9] [&_h1]:text-[22px] [&_h1]:font-bold [&_h1]:mt-6 [&_h1]:mb-3 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:mt-6 [&_h2]:mb-3 [&_h3]:text-[16px] [&_h3]:font-semibold [&_h3]:mt-5 [&_h3]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_li]:mb-1.5 [&_blockquote]:border-l-[3px] [&_blockquote]:border-[#3478f6] [&_blockquote]:pl-4 [&_blockquote]:text-[#666] [&_blockquote]:italic [&_blockquote]:my-4 [&_pre]:bg-[#f5f6fa] [&_pre]:p-4 [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_pre]:text-[13px] [&_code]:bg-[#f0f1f5] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-[13px] [&_a]:text-[#3478f6] [&_a]:underline [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-4 [&_hr]:my-6 [&_hr]:border-[#e5e7eb]";
                  if (hasHtml) {
                    return <div dangerouslySetInnerHTML={{ __html: text }} className={proseClass} />;
                  }
                  // Check for Markdown (from Jina Reader)
                  const hasMd = /^#{1,6}\s|\*\*|^\- |\!\[|\[.+\]\(.+\)|```/m.test(text);
                  if (hasMd) {
                    return <div dangerouslySetInnerHTML={{ __html: mdToHtml(text) }} className={proseClass} />;
                  }
                  return text.split(/\n{2,}|\n/).filter((p: string) => p.trim()).map((p: string, i: number) => (
                    <p key={i} className="mb-4" style={{ textIndent: '2em' }}>{p.trim()}</p>
                  ));
                })()}
              </div>
              <a href={selectedArticle.url} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 mt-6 px-5 py-2.5 rounded-lg text-[13px] font-medium text-[#3478f6] bg-[#3478f610] border border-[#3478f630] hover:bg-[#3478f620] transition-colors">
                🔗 打开原文
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============ WORKSPACE ============
function WorkspaceView() {
  const readLS = (): Workspace[] => {
    try { return JSON.parse(localStorage.getItem('forge_workspaces') || '[]'); } catch { return []; }
  };
  const [wsTab, setWsTab] = useState(0);
  const workspaces = readLS();
  const handleNew = () => {
    const id = `ws-${Date.now()}`;
    localStorage.setItem('forge_workspaces', JSON.stringify([...workspaces, { id, name: `工作台 ${workspaces.length + 1}`, cards: [], camera: { x: 0, y: 0, z: 1 } }]));
    localStorage.setItem('forge_active_ws', id);
    window.location.href = '/workspace';
  };
  const openWs = (id: string) => { localStorage.setItem('forge_active_ws', id); window.location.href = '/workspace'; };

  const gradients = [
    'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    'linear-gradient(135deg, #0ea5e9 0%, #3478f6 100%)',
    'linear-gradient(135deg, #f97316 0%, #ef4444 100%)',
    'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    'linear-gradient(135deg, #8b5cf6 0%, #d946ef 100%)',
    'linear-gradient(135deg, #1a1a2e 0%, #3478f6 100%)',
  ];

  return (
    <div className="h-full overflow-y-auto">
      {/* Hero */}
      <div className="px-8 pt-8 pb-6">
        <div className="flex items-end justify-between mb-2">
          <div>
            <p className="text-[11px] text-[#8c8ca1] dark:text-[#888] uppercase tracking-widest mb-1">Workspace</p>
            <h2 className="text-[28px] font-bold text-[#1a1a2e] dark:text-white leading-tight">工作区</h2>
          </div>
          <button onClick={handleNew}
            className="flex items-center gap-2 px-5 py-2.5 text-[13px] font-medium rounded-xl transition-all text-white hover:shadow-lg hover:shadow-[#3478f6]/20"
            style={{ background: 'linear-gradient(135deg, #3478f6, #8b5cf6)' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 5v14M5 12h14" /></svg>
            新建工作区
          </button>
        </div>
        <p className="text-[13px] text-[#8c8ca1] dark:text-[#888]">你的 AI 信息工作台，在这里整理、分析、创作</p>
      </div>

      {/* Tabs */}
      <div className="px-8 flex items-center gap-6 border-b border-[#ececf0] dark:border-[#1e1e2e]">
        {['最近使用', '全部工作区', '已归档'].map((label, i) => (
          <button key={label} onClick={() => setWsTab(i)}
            className={`pb-3 text-[13px] transition-colors border-b-2 ${
              wsTab === i ? 'text-[#1a1a2e] dark:text-white font-medium border-[#3478f6]' : 'text-[#8c8ca1] dark:text-[#888] border-transparent hover:text-[#5a5a72]'
            }`}>{label}</button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center gap-2 pb-3">
          <button className="w-8 h-8 rounded-lg bg-[#f0f1f5] dark:bg-[#1a1a28] flex items-center justify-center text-[#8c8ca1] dark:text-[#888] hover:bg-[#e4e6ee] dark:hover:bg-[#24243a] transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          </button>
          <button className="w-8 h-8 rounded-lg flex items-center justify-center text-[#b0b0c0] dark:text-[#666] hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
          </button>
        </div>
      </div>

      {/* Grid */}
      <div className="px-8 py-6">
        <div className="grid grid-cols-4 gap-5">
          {workspaces.map((ws, wi) => (
            <div key={ws.id} onClick={() => openWs(ws.id)}
              className="cursor-pointer rounded-2xl overflow-hidden hover:shadow-xl transition-all duration-300 group bg-white dark:bg-[#12121c] border border-[#ececf0] dark:border-[#1e1e2e] hover:border-transparent">
              {/* Preview */}
              <div className="h-[180px] relative overflow-hidden">
                {ws.cards.length === 0 ? (
                  <div className="w-full h-full flex items-center justify-center" style={{ background: gradients[wi % gradients.length] }}>
                    <div className="text-white/30">
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-full relative" style={{ background: gradients[wi % gradients.length] }}>
                    <div className="absolute inset-2 bg-white/95 rounded-lg overflow-hidden" style={{ transform: 'scale(0.9)', transformOrigin: 'center' }}>
                      <div className="p-3" style={{ transform: 'scale(0.4)', transformOrigin: 'top left' }}>
                        {ws.cards.slice(0, 8).map(card => (
                          <div key={card.id} className="absolute rounded bg-white dark:bg-[#12121c] border border-[#e4e6ee] shadow-sm"
                            style={{ left: card.x + 100, top: card.y + 40, width: card.type === 'category' ? 380 : 240, height: 70 }}>
                            <div className="px-2.5 py-2">
                              <div className="w-14 h-1.5 bg-[#e4e6ee] rounded-full mb-1" />
                              <div className="w-20 h-1 bg-[#f0f1f5] dark:bg-[#1a1a28] rounded-full" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {/* Hover overlay */}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity px-4 py-2 bg-white/90 backdrop-blur rounded-lg text-[12px] font-medium text-[#1a1a2e] dark:text-white shadow-lg">
                    打开工作区
                  </span>
                </div>
              </div>
              {/* Info */}
              <div className="px-4 py-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-5 h-5 rounded-md shrink-0" style={{ background: gradients[wi % gradients.length] }} />
                  <p className="text-[13px] font-medium text-[#1a1a2e] dark:text-white group-hover:text-[#3478f6] transition-colors truncate">{ws.name}</p>
                </div>
                <p className="text-[11px] text-[#8c8ca1] dark:text-[#888] pl-7">{ws.cards.length} 个卡片 · 最近编辑</p>
              </div>
            </div>
          ))}

          {/* New workspace */}
          <div onClick={handleNew}
            className="cursor-pointer rounded-2xl border-2 border-dashed border-[#d0d5e0] dark:border-[#2a2a3a] overflow-hidden hover:border-[#3478f6] hover:bg-[#fafbff] dark:hover:bg-[#0d1a3a] transition-all flex flex-col items-center justify-center min-h-[248px] group">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 transition-all group-hover:shadow-lg group-hover:shadow-[#3478f6]/15"
              style={{ background: 'linear-gradient(135deg, #3478f6, #8b5cf6)' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
            </div>
            <p className="text-[13px] font-medium text-[#8c8ca1] dark:text-[#888] group-hover:text-[#3478f6] transition-colors">新建工作区</p>
            <p className="text-[11px] text-[#c0c8d8] mt-0.5">开始新的信息整理</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============ KNOWLEDGE ============
function KnowledgeView() {
  const [kbTab, setKbTab] = useState(0);
  const [searchVal, setSearchVal] = useState('');

  const collections = [
    { id: 'llm', name: 'LLM 模型档案', desc: 'GPT、Claude、Llama、Gemini 等主流模型技术资料', icon: '🧠', count: 128, gradient: 'linear-gradient(135deg, #3478f6, #0ea5e9)' },
    { id: 'paper', name: '学术论文库', desc: 'AI 领域高影响力论文，按研究方向分类整理', icon: '📄', count: 256, gradient: 'linear-gradient(135deg, #8b5cf6, #d946ef)' },
    { id: 'product', name: '产品案例库', desc: 'AI 产品发布、商业落地案例与竞品分析', icon: '🚀', count: 89, gradient: 'linear-gradient(135deg, #f97316, #ef4444)' },
    { id: 'tool', name: '工具与框架', desc: 'LangChain、Dify、Cursor 等开发工具使用指南', icon: '🔧', count: 64, gradient: 'linear-gradient(135deg, #10b981, #059669)' },
    { id: 'investor', name: '投融资动态', desc: 'AI 领域融资事件、投资机构布局分析', icon: '💰', count: 73, gradient: 'linear-gradient(135deg, #f59e0b, #d97706)' },
    { id: 'policy', name: '政策与合规', desc: '全球 AI 监管政策、安全标准与伦理准则', icon: '⚖️', count: 42, gradient: 'linear-gradient(135deg, #64748b, #475569)' },
  ];

  const recentDocs = [
    { title: 'Claude 4 技术报告解读', tag: '模型分析', time: '2 小时前', color: '#3478f6' },
    { title: 'Sora 关停事件复盘', tag: '行业动态', time: '5 小时前', color: '#ef4444' },
    { title: 'RAG 最佳实践 2026', tag: '技术指南', time: '1 天前', color: '#10b981' },
    { title: 'AI Agent 架构模式', tag: '技术深度', time: '1 天前', color: '#8b5cf6' },
    { title: '大模型推理优化综述', tag: '论文精读', time: '2 天前', color: '#f59e0b' },
    { title: 'MCP 协议详解', tag: '技术标准', time: '3 天前', color: '#0ea5e9' },
  ];

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="px-8 pt-8 pb-4">
        <div className="flex items-end justify-between mb-5">
          <div>
            <p className="text-[11px] text-[#8c8ca1] dark:text-[#888] uppercase tracking-widest mb-1">Knowledge Base</p>
            <h2 className="text-[28px] font-bold text-[#1a1a2e] dark:text-white leading-tight">知识库</h2>
          </div>
          <button className="flex items-center gap-2 px-4 py-2 text-[13px] font-medium rounded-xl text-white hover:shadow-lg transition-all"
            style={{ background: 'linear-gradient(135deg, #3478f6, #8b5cf6)' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14"/></svg>
            新建知识集
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-5">
          <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#b0b0c0] dark:text-[#666]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input value={searchVal} onChange={e => setSearchVal(e.target.value)}
            placeholder="搜索知识库内容..."
            className="w-full pl-11 pr-4 py-3 bg-white dark:bg-[#12121c] rounded-xl text-[13px] text-[#1a1a2e] dark:text-white placeholder-[#b0b0c0] dark:placeholder-[#555] border border-[#ececf0] dark:border-[#1e1e2e] outline-none focus:border-[#3478f6]/40 focus:shadow-sm transition-all" />
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-6 border-b border-[#ececf0] dark:border-[#1e1e2e]">
          {['知识集合', '最近浏览', '我的收藏'].map((label, i) => (
            <button key={label} onClick={() => setKbTab(i)}
              className={`pb-3 text-[13px] transition-colors border-b-2 ${
                kbTab === i ? 'text-[#1a1a2e] dark:text-white font-medium border-[#3478f6]' : 'text-[#8c8ca1] dark:text-[#888] border-transparent hover:text-[#5a5a72]'
              }`}>{label}</button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="px-8 py-6">
        {kbTab === 0 && (
          <>
            {/* Collections grid */}
            <div className="grid grid-cols-3 gap-4 mb-8">
              {collections.map(c => (
                <div key={c.id} className="bg-white dark:bg-[#12121c] rounded-2xl border border-[#ececf0] dark:border-[#1e1e2e] overflow-hidden hover:shadow-lg hover:border-transparent transition-all cursor-pointer group">
                  <div className="h-[6px]" style={{ background: c.gradient }} />
                  <div className="p-5">
                    <div className="flex items-start justify-between mb-3">
                      <span className="text-[28px]">{c.icon}</span>
                      <span className="text-[11px] text-[#8c8ca1] dark:text-[#888] bg-[#f5f6fa] dark:bg-[#0c0c14] px-2 py-0.5 rounded-full">{c.count} 篇</span>
                    </div>
                    <h3 className="text-[15px] font-semibold text-[#1a1a2e] dark:text-white mb-1 group-hover:text-[#3478f6] transition-colors">{c.name}</h3>
                    <p className="text-[12px] text-[#8c8ca1] dark:text-[#888] leading-relaxed">{c.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Recent docs */}
            <h3 className="text-[16px] font-semibold text-[#1a1a2e] dark:text-white mb-4">最近更新</h3>
            <div className="bg-white dark:bg-[#12121c] rounded-2xl border border-[#ececf0] dark:border-[#1e1e2e] overflow-hidden">
              {recentDocs.map((doc, i) => (
                <div key={doc.title} className={`flex items-center gap-4 px-5 py-3.5 hover:bg-[#f9fafb] dark:hover:bg-[#13131a] transition-colors cursor-pointer ${i < recentDocs.length - 1 ? 'border-b border-[#f5f6fa] dark:border-[#1a1a28]' : ''}`}>
                  <div className="w-1 h-8 rounded-full shrink-0" style={{ background: doc.color }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-[#1a1a2e] dark:text-white truncate">{doc.title}</p>
                    <span className="text-[11px] text-[#8c8ca1] dark:text-[#888]">{doc.tag}</span>
                  </div>
                  <span className="text-[11px] text-[#b0b0c0] dark:text-[#666] shrink-0">{doc.time}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#d0d5e0" strokeWidth="2" className="shrink-0"><path d="M9 18l6-6-6-6"/></svg>
                </div>
              ))}
            </div>
          </>
        )}

        {kbTab === 1 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#f0f4ff] dark:bg-[#0d1a3a] flex items-center justify-center mb-4">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#3478f6" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            </div>
            <p className="text-[14px] text-[#5a5a72] dark:text-[#aaa] mb-1">暂无浏览记录</p>
            <p className="text-[12px] text-[#b0b0c0] dark:text-[#666]">浏览知识集合后，记录将出现在这里</p>
          </div>
        )}

        {kbTab === 2 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#f0f4ff] dark:bg-[#0d1a3a] flex items-center justify-center mb-4">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#3478f6" strokeWidth="1.5"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            </div>
            <p className="text-[14px] text-[#5a5a72] dark:text-[#aaa] mb-1">暂无收藏内容</p>
            <p className="text-[12px] text-[#b0b0c0] dark:text-[#666]">收藏知识文档后，将出现在这里</p>
          </div>
        )}
      </div>
    </div>
  );
}
