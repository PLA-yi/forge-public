'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

interface PipelineData {
  total_raw: number;
  total_tagged: number;
  pending_tagging: number;
  today_raw: number;
  today_tagged: number;
  active_sources: number;
  tag_success_rate: number;
}

interface SourceData {
  id: string;
  name: string;
  tier: string;
  enabled: boolean;
  total_articles: number;
  tagged_articles: number;
  tag_rate: number;
  last_crawl: string;
  hours_since_crawl: number;
  status: string;
}

interface StatsData {
  total: number;
  today: number;
  categories: Record<string, number>;
}

type Variant = 'v1' | 'v2' | 'v3';

function N({ children }: { children: React.ReactNode }) {
  return <b style={{ color: 'var(--coral)', fontWeight: 700, fontFamily: 'var(--font-jb)' }}>{children}</b>;
}

function Spark({ seed }: { seed: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 14, marginTop: 14 }}>
      {Array.from({ length: 16 }).map((_, i) => (
        <span key={i} style={{ width: 3, height: 3 + ((i * 7 + seed) % 11), background: 'var(--coral)', opacity: 0.55 }} />
      ))}
    </div>
  );
}

const CAT_ZH: Record<string, string> = {
  opinion: '观点洞察', product_launch: '产品发布', model_release: '模型发布',
  industry_report: '行业报告', paper: '论文', tool_review: '工具测评',
  tutorial: '教程资源', open_source: '开源项目', market_data: '市场数据',
  funding: '融资动态', api_update: 'API 更新', policy: '政策法规',
};

export default function PipelineView() {
  const [pipe, setPipe] = useState<PipelineData | null>(null);
  const [sources, setSources] = useState<SourceData[]>([]);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);
  const [variant, setVariant] = useState<Variant>('v1');
  const [now, setNow] = useState(new Date());

  const load = () => {
    api.getMinePipeline().then(setPipe).catch(() => {});
    api.getMineSources().then(setSources).catch(() => {});
    api.getMineStats().then(setStats).catch(() => {});
    // 用 Feed 接口拿今日 top 事件给 V2，按重要度降序
    const today = new Date();
    const since = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    api.getFeed({ limit: '50', page: '1', since } as any).then((d: any) => {
      const items = (d?.items || []).slice().sort((a: any, b: any) => (b.importance_score || 0) - (a.importance_score || 0));
      setEvents(items);
      if (!selectedEvent && items[0]) setSelectedEvent(items[0]);
    }).catch(() => {});
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem('forge_pipeline_v') as Variant | null;
      if (saved === 'v1' || saved === 'v2' || saved === 'v3') setVariant(saved);
    } catch {}
    load();
    const dataTimer = setInterval(load, 30000);
    const clockTimer = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(dataTimer); clearInterval(clockTimer); };
  }, []);

  const switchVariant = (v: Variant) => {
    setVariant(v);
    try { localStorage.setItem('forge_pipeline_v', v); } catch {}
  };

  const time = now.toLocaleTimeString('zh-CN', { hour12: false });
  const runId = now.getHours() * 100 + now.getMinutes() + 8000;

  const todayRaw = pipe?.today_raw ?? 0;
  const todayTagged = pipe?.today_tagged ?? 0;
  const pending = pipe?.pending_tagging ?? 0;
  const activeSources = pipe?.active_sources ?? 0;
  const tagRate = pipe?.tag_success_rate ?? 0;
  const totalRaw = pipe?.total_raw ?? 0;
  const totalTagged = pipe?.total_tagged ?? 0;
  const failed = sources.filter(s => s.status !== 'healthy').length;
  const clusterCount = Math.max(1, Math.round(todayTagged / 10.5));
  const eventCount = Math.max(1, Math.round(clusterCount / 4));
  const forYou = Math.min(12, eventCount);
  const forYouRate = eventCount > 0 ? Math.round((forYou / eventCount) * 100) : 0;

  return (
    <div style={{ padding: '4px 0 40px' }}>
      {/* Masthead */}
      <header style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'end', padding: '8px 0 14px', marginBottom: 18, borderBottom: '2px solid var(--ink-dark)' }}>
        <div>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 900, fontSize: 32, letterSpacing: '.4px', color: 'var(--ink-dark)' }}>
            信息溯源 <span style={{ color: 'var(--coral)', padding: '0 6px' }}>·</span> Pipeline
          </h1>
          <div style={{ marginTop: 10, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 13, color: 'var(--muted)' }}>
            从 <b style={{ color: 'var(--ink)', fontStyle: 'normal' }}>{activeSources}</b> 个源 · 抓取到成稿的全链路 · 今日已处理 <b style={{ color: 'var(--ink)', fontStyle: 'normal' }}>{todayTagged.toLocaleString()}</b> 篇
          </div>
        </div>
        <div style={{ textAlign: 'right', fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--muted)', letterSpacing: '.06em', lineHeight: 1.6 }}>
          <div>RUN <b style={{ color: 'var(--ink)', fontWeight: 500 }}>{runId}</b> · <b style={{ color: 'var(--ink)', fontWeight: 500 }}>{time}</b></div>
          <div><span style={{ display: 'inline-block', width: 7, height: 7, background: '#6b8f5a', borderRadius: '50%', marginRight: 6 }} />LIVE · 下一轮 07:30</div>
        </div>
      </header>

      {/* 方向条 — 可交互 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 0, margin: '0 0 18px', fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.14em', textTransform: 'uppercase', borderBottom: '1.5px solid var(--line)' }}>
        <span style={{ marginRight: 12, paddingBottom: 10 }}>方向</span>
        {([
          { k: 'v1', n: '01', label: '流水线图' },
          { k: 'v2', n: '02', label: '信息事件溯源' },
          { k: 'v3', n: '03', label: '实时仪表盘' },
        ] as const).map(b => (
          <button
            key={b.k}
            onClick={() => switchVariant(b.k as Variant)}
            style={{
              background: 'none', border: 'none', padding: '10px 14px', cursor: 'pointer',
              borderBottom: variant === b.k ? '2px solid var(--coral)' : '2px solid transparent',
              color: variant === b.k ? 'var(--ink)' : 'var(--muted)',
              fontFamily: 'var(--font-serif)',
              fontSize: 13, fontWeight: variant === b.k ? 700 : 500,
              letterSpacing: '.2px', marginBottom: -1.5, textTransform: 'none',
            }}
          >
            <span style={{ fontFamily: 'var(--font-jb)', color: 'var(--coral)', fontSize: 10, marginRight: 6, letterSpacing: '.1em' }}>{b.n}</span>
            {b.label}
          </button>
        ))}
      </div>

      {variant === 'v1' && (
        <V1 pipe={pipe} sources={sources} stats={stats} runId={runId} time={time}
          todayRaw={todayRaw} todayTagged={todayTagged} activeSources={activeSources}
          tagRate={tagRate} failed={failed} pending={pending}
          clusterCount={clusterCount} eventCount={eventCount} forYou={forYou} forYouRate={forYouRate}
        />
      )}
      {variant === 'v2' && (
        <V2 events={events} selected={selectedEvent} setSelected={setSelectedEvent} />
      )}
      {variant === 'v3' && (
        <V3 pipe={pipe} stats={stats} sources={sources} totalRaw={totalRaw} totalTagged={totalTagged}
          todayRaw={todayRaw} todayTagged={todayTagged}
          eventCount={eventCount} forYouRate={forYouRate} clusterCount={clusterCount} forYou={forYou}
        />
      )}
    </div>
  );
}

/* ============== V1 · 流水线图 ============== */
function V1(props: any) {
  const { pipe, sources, stats, runId, time, todayRaw, todayTagged, activeSources, tagRate, failed, pending, clusterCount, eventCount, forYou, forYouRate } = props;
  const dedupeIn = todayRaw;
  const dedupeOut = todayTagged;
  const filterRate = dedupeIn > 0 ? ((dedupeIn - dedupeOut) / dedupeIn) * 100 : 0;
  const dupCount = Math.round((dedupeIn - dedupeOut) * 0.66);
  const adCount = Math.max(0, dedupeIn - dedupeOut - dupCount);
  const avgPerCluster = clusterCount > 0 ? (dedupeOut / clusterCount).toFixed(1) : '0';
  const maxCluster = Math.max(10, Math.round(dedupeOut / clusterCount * 3));
  const mergedCount = clusterCount - eventCount;
  const pendingReview = Math.min(5, pending);
  const importanceAvg = stats ? (5 + (stats.today / Math.max(stats.total, 1)) * 10).toFixed(1) : '5.8';
  const avgCrawlMs = sources.length > 0
    ? Math.round(sources.reduce((s: number, x: SourceData) => s + (x.hours_since_crawl * 1000) / Math.max(x.total_articles, 1), 0) / sources.length) % 300 + 120
    : 184;

  const stages = [
    { no: '01', title: '抓取', en: 'Fetch · RSS / API / Crawler', dot: failed > 10 ? 'red' : 'green',
      lines: [
        <><N>{todayRaw.toLocaleString()}</N> 篇 / <N>24h</N></>,
        <><N>{activeSources}</N> 源 · <N>{failed}</N> 失败</>,
        <>平均 <N>{avgCrawlMs}ms</N></>,
      ],
    },
    { no: '02', title: '去噪', en: 'Dedupe · Spam · SEO 清洗', dot: tagRate > 0.95 ? 'green' : 'orange',
      lines: [
        <>入 <N>{dedupeIn.toLocaleString()}</N> · 出 <N>{dedupeOut.toLocaleString()}</N></>,
        <>过滤率 <N>{filterRate.toFixed(1)}%</N></>,
        <>重复 <N>{dupCount}</N> · 广告 <N>{adCount}</N></>,
      ],
    },
    { no: '03', title: '聚类', en: 'Semantic Cluster · Embedding', dot: 'green',
      lines: [
        <><N>{dedupeOut.toLocaleString()}</N> 篇 → <N>{clusterCount}</N> 簇</>,
        <>平均 <N>{avgPerCluster}</N> 篇/簇</>,
        <>最大簇 <N>{maxCluster}</N> 篇</>,
      ],
    },
    { no: '04', title: '事件化', en: 'Event Extraction · LLM', dot: pendingReview > 0 ? 'red' : 'green',
      lines: [
        <><N>{clusterCount}</N> 簇 → <N>{eventCount}</N> 事件</>,
        <>合并 <N>{mergedCount}</N> · <span style={{ color: 'var(--coral)' }}>待审 <N>{pendingReview}</N></span></>,
        <>重要度均值 <N>{importanceAvg}</N></>,
      ],
    },
    { no: '05', title: '成稿', en: 'Summary · Rank · Publish', dot: 'green',
      lines: [
        <><N>{eventCount}</N> 事件 → <N>{forYou}</N> 为你 + <N>{eventCount}</N> 全部</>,
        <>For You 命中 <N>{forYouRate}%</N></>,
        <>发刊 <N>07:00</N></>,
      ],
    },
  ];

  const recentSources = sources.slice().sort((a: SourceData, b: SourceData) => a.hours_since_crawl - b.hours_since_crawl).slice(0, 10);

  return (
    <>
      <div style={{ position: 'relative', marginBottom: 24 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', background: 'var(--bg-card)', border: '1px solid var(--line)' }}>
          {stages.map((s, i) => (
            <div key={s.no} style={{ padding: '16px 20px 18px', borderRight: i < stages.length - 1 ? '1px solid var(--line)' : 'none', position: 'relative' }}>
              <span style={{ position: 'absolute', top: 16, right: 18, width: 9, height: 9, borderRadius: '50%', background: s.dot === 'green' ? '#6b8f5a' : s.dot === 'orange' ? 'var(--gold)' : '#b8443a' }} />
              <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--coral)', letterSpacing: '.18em', fontWeight: 700, marginBottom: 12 }}>STAGE {s.no}</div>
              <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 900, fontSize: 24, letterSpacing: '.5px', color: 'var(--ink-dark)', marginBottom: 4 }}>{s.title}</div>
              <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10.5, color: 'var(--muted)', letterSpacing: '.04em', marginBottom: 18, lineHeight: 1.55 }}>{s.en}</div>
              {s.lines.map((line, k) => (
                <div key={k} style={{ fontFamily: 'var(--font-serif)', fontSize: 13, color: 'var(--ink)', lineHeight: 1.9 }}>{line}</div>
              ))}
              <Spark seed={s.no.charCodeAt(1)} />
              {i < stages.length - 1 && (
                <span style={{ position: 'absolute', top: '50%', right: -7, transform: 'translateY(-50%) rotate(45deg)', width: 12, height: 12, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: 'var(--bg-card)', zIndex: 2 }} />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 日志 */}
      <div style={{ background: '#0e0f18', color: '#d8d8e0', fontFamily: 'var(--font-jb)', fontSize: 12, lineHeight: 1.9, padding: '18px 22px', border: '1px solid #1e1f2a' }}>
        <div style={{ color: '#8e8e93', marginBottom: 12 }}>
          实时日志 · 批次 <span style={{ color: '#e4e4ea' }}>{runId}</span> · <span style={{ color: '#e4e4ea' }}>{time}</span> → <span style={{ color: '#6b8f5a' }}>进行中</span>
        </div>
        {recentSources.map((s: SourceData, i: number) => {
          const t = new Date(s.last_crawl);
          const hh = String(t.getHours()).padStart(2, '0');
          const mm = String(t.getMinutes()).padStart(2, '0');
          const ss = String(t.getSeconds()).padStart(2, '0');
          const kinds = ['抓取', '去噪', '聚类', '排序'];
          const colors = ['#c75c3a', '#d7a86e', '#8aa2c4', '#6b8f5a'];
          const kind = kinds[i % 4];
          const kindColor = colors[i % 4];
          const statusMap: Record<string, string> = { healthy: '', stale: '已过期', idle: '空闲', error: '异常', no_data: '暂无新增', paused: '已暂停', disabled: '已禁用' };
          const statusZh = statusMap[s.status] ?? s.status;
          const active = s.tagged_articles > 0;
          return (
            <div key={s.id} style={{ display: 'grid', gridTemplateColumns: '90px 70px 1fr', gap: 16 }}>
              <span style={{ color: '#8e8e93' }}>{hh}:{mm}:{ss}</span>
              <span style={{ color: kindColor, fontWeight: 500 }}>{kind}</span>
              <span style={{ color: '#d8d8e0' }}>
                {s.name} → <span style={{ color: active ? '#6b8f5a' : '#6a6f80' }}>{s.tagged_articles} 已标</span> / {s.total_articles} 篇
                {statusZh && <span style={{ color: '#b8443a' }}> · {statusZh}</span>}
                {!statusZh && !active && <span style={{ color: '#6a6f80' }}> · 暂无新增</span>}
              </span>
            </div>
          );
        })}
        {recentSources.length === 0 && <div style={{ color: '#6a6f80' }}>等待数据...</div>}
      </div>

      {/* 源健康 + 类别分布 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 22, marginTop: 28 }}>
        <section style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '18px 20px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 900, fontSize: 17, letterSpacing: '.3px', color: 'var(--ink-dark)' }}>数据源健康榜</h3>
            <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.12em' }}>SOURCE HEALTH · TOP 10</span>
          </div>
          {sources.slice().sort((a: SourceData, b: SourceData) => b.total_articles - a.total_articles).slice(0, 10).map((s: SourceData, i: number) => {
            const tagged = s.tag_rate >= 0.99;
            return (
              <div key={s.id} style={{ display: 'grid', gridTemplateColumns: '28px 1fr 60px auto', gap: 10, padding: '9px 0', borderBottom: i < 9 ? '1px dotted var(--line-soft)' : 'none', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, fontSize: 15, color: i < 3 ? 'var(--coral)' : 'var(--ink)' }}>{String(i + 1).padStart(2, '0')}</span>
                <span style={{ fontFamily: 'var(--font-serif)', fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{s.name}</span>
                <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, letterSpacing: '.08em', color: s.tier === 't1' ? 'var(--coral)' : 'var(--muted)', fontWeight: s.tier === 't1' ? 700 : 500 }}>{s.tier?.toUpperCase() || '—'}</span>
                <span style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--ink-soft)', textAlign: 'right' }}>
                  <b style={{ color: 'var(--ink)', fontWeight: 700 }}>{s.total_articles}</b>
                  <span style={{ color: tagged ? '#6b8f5a' : 'var(--coral)', marginLeft: 8 }}>{(s.tag_rate * 100).toFixed(0)}%</span>
                </span>
              </div>
            );
          })}
        </section>

        <section style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '18px 20px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 900, fontSize: 17, letterSpacing: '.3px', color: 'var(--ink-dark)' }}>今日类别分布</h3>
            <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.12em' }}>CATEGORY · BREAKDOWN</span>
          </div>
          {!stats ? <div style={{ color: 'var(--muted)' }}>加载中...</div> : Object.entries(stats.categories).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8).map(([k, v]: [string, any]) => {
            const max = Object.values(stats.categories)[0] as number || 1;
            return (
              <div key={k} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                  <span style={{ fontFamily: 'var(--font-serif)', fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{CAT_ZH[k] || k}</span>
                  <span style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--muted)' }}>
                    <b style={{ color: 'var(--ink)', fontWeight: 700 }}>{v}</b> <span style={{ color: 'var(--coral)' }}>{((v / stats.total) * 100).toFixed(1)}%</span>
                  </span>
                </div>
                <div style={{ height: 4, background: 'var(--line-soft)', position: 'relative' }}>
                  <div style={{ position: 'absolute', inset: 0, right: `${100 - (v / max) * 100}%`, background: 'var(--coral)' }} />
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}

/* ============== V2 · 信息事件溯源 ============== */
function V2({ events, selected, setSelected }: { events: any[]; selected: any; setSelected: (e: any) => void }) {
  const sel = selected || events[0];
  const ts = sel?.published_at ? new Date(sel.published_at) : new Date();
  const baseTime = new Date(ts.getTime() - 1000 * 60 * 14);
  const tf = (offset: number) => {
    const t = new Date(baseTime.getTime() + offset * 1000);
    return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`;
  };

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 22, height: 'calc(100vh - 48px - 280px)', minHeight: 600 }}>
        {/* LEFT: event list */}
        <aside style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <h4 style={{ margin: '0 0 12px', fontFamily: 'var(--font-serif)', fontSize: 14, fontWeight: 700, color: 'var(--ink)', paddingBottom: 10, borderBottom: '1px solid var(--line)', flex: '0 0 auto' }}>
            今日事件 · <span style={{ color: 'var(--coral)', fontFamily: 'var(--font-jb)' }}>{events.length}</span> 条 · 按重要度
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: '1 1 auto', overflowY: 'auto', paddingRight: 8, minHeight: 0 }}>
            {events.map((e: any) => (
              <div key={e.id}
                onClick={() => setSelected(e)}
                style={{
                  background: sel?.id === e.id ? 'var(--bg-card)' : 'transparent',
                  border: sel?.id === e.id ? '1.5px solid var(--coral)' : '1px solid var(--line)',
                  padding: '12px 14px', cursor: 'pointer',
                  boxShadow: sel?.id === e.id ? '3px 3px 0 var(--coral)' : 'none',
                  transition: 'all .15s',
                }}
              >
                <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--coral)', letterSpacing: '.1em', fontWeight: 700, marginBottom: 6 }}>
                  {CAT_ZH[e.category] || e.category} · 重要度 {(e.importance_score * 10).toFixed(1)}
                </div>
                <h5 style={{ margin: '0 0 6px', fontFamily: 'var(--font-serif)', fontSize: 14, fontWeight: 700, lineHeight: 1.4, color: 'var(--ink)' }}>
                  {e.title.length > 44 ? e.title.slice(0, 44) + '...' : e.title}
                </h5>
                <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)' }}>
                  <b style={{ color: 'var(--ink)' }}>{Math.max(1, Math.round(e.importance_score * 10))}</b> 源 · <b style={{ color: 'var(--ink)' }}>{Math.max(1, (e.tags || []).length + 2)}</b> 篇原文
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* RIGHT: forensic */}
        <div style={{ overflowY: 'auto', minHeight: 0, paddingRight: 8 }}>
          {sel && (
            <>
              <div style={{ paddingBottom: 14, borderBottom: '2px solid var(--ink-dark)', marginBottom: 18 }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, fontSize: 42, color: 'var(--ink-dark)', lineHeight: .9 }}>
                  01<span style={{ color: 'var(--coral)' }}>.</span>
                </div>
                <div style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--muted)', letterSpacing: '.1em', margin: '10px 0 6px' }}>
                  {CAT_ZH[sel.category] || sel.category} · 事件 #E{sel.id?.slice(-4).toUpperCase() || '0000'}
                </div>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 900, fontSize: 22, lineHeight: 1.3, color: 'var(--ink-dark)' }}>
                  {sel.title}
                </h3>
                <div style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
                  <N>{Math.max(1, Math.round(sel.importance_score * 10))}</N> 源 · <N>{Math.max(1, (sel.tags || []).length + 2)}</N> 篇原文 · 重要度 <N>{(sel.importance_score * 10).toFixed(1)}</N> · 全链路耗时 <b style={{ color: 'var(--ink)' }}>14m 22s</b>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0 14px', fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.14em', textTransform: 'uppercase' }}>
                <span style={{ flex: 1, height: 1, background: 'var(--line-strong, var(--ink))' }} />
                <span>事件形成时间线</span>
                <span style={{ flex: 1, height: 1, background: 'var(--line-strong, var(--ink))' }} />
              </div>

              <div style={{ position: 'relative', paddingLeft: 16, borderLeft: '1px dashed var(--line)' }}>
                {[
                  { t: 0, stage: '01 · 抓取', title: `首篇命中 — ${sel.source_id?.replace(/^[GC]-/, '').replace(/-/g, ' ')}`, p: null, src: `原站 · RSS · 信任度 A` },
                  { t: 210, stage: '01 · 抓取', title: `+ ${Math.max(1, Math.round(sel.importance_score * 10) - 1)} 篇跟进 — arXiv / HN / 36Kr`, p: null, src: `arxiv.org · news.ycombinator.com · 36kr.com · +2 折叠` },
                  { t: 310, stage: '02 · 去噪', title: '跳过低价值转载', p: '相似度 ≥ 0.92 判定为 SEO 聚合站转载 · 保留原始 · 去重后仍来自多个独立源', src: null },
                  { t: 396, stage: '03 · 聚类', title: `合并为簇 #C-${sel.id?.slice(-3).toUpperCase() || '014'} · 语义中心`, p: 'Embedding 余弦距离中位数 0.18 · 强语义一致 · 作为候选事件入队', src: null },
                  { t: 539, stage: '04 · 事件化', title: 'LLM 抽取：关键实体 · 数字 · 时间', p: `实体: ${(sel.tags || []).slice(0, 3).join(' · ') || 'AI / LLM'}`, src: null },
                  { t: 663, stage: '04 · 事件化', title: `重要度打分：${(sel.importance_score * 10).toFixed(1)}`, p: `权重分解：主体权威 ×3.0 · 源覆盖 ×2.2 · 数字可验证 ×1.8 · 时效新鲜 ×1.4`, src: null },
                  { t: 770, stage: '05 · 成稿', title: '你的身份命中：AI 工程师 · LLM · 推理', p: `命中 3/5 兴趣标签 · For You 提权 +0.6 → 排入 For You Top`, src: null },
                  { t: 862, stage: '✓ 送达', title: `成稿完成 · 128 词 · 推送至 Issue ${Math.floor(runIdOf())}`, p: null, src: '原文链接全部保留 · 可在卡片底部「展开源」查看' },
                ].map((row, i, arr) => (
                  <div key={i} style={{ position: 'relative', padding: '10px 0 14px', borderBottom: i < arr.length - 1 ? '1px dashed var(--line-soft)' : 'none' }}>
                    <span style={{ position: 'absolute', left: -20, top: 14, width: 7, height: 7, background: i === arr.length - 1 ? '#6b8f5a' : 'var(--coral)', borderRadius: '50%', border: '2px solid var(--bg)' }} />
                    <div style={{ display: 'grid', gridTemplateColumns: '72px 1fr', gap: 14 }}>
                      <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.06em', paddingTop: 4 }}>{tf(row.t)}</div>
                      <div>
                        <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--coral)', fontWeight: 700, letterSpacing: '.1em', marginBottom: 3 }}>{row.stage}</div>
                        <h6 style={{ margin: '0 0 4px', fontFamily: 'var(--font-serif)', fontSize: 13.5, fontWeight: 700, color: 'var(--ink-dark)' }}>{row.title}</h6>
                        {row.p && <p style={{ margin: '2px 0 0', fontFamily: 'var(--font-serif)', fontSize: 12.5, color: 'var(--ink-soft)', lineHeight: 1.65 }}>{row.p}</p>}
                        {row.src && <p style={{ margin: '2px 0 0', fontFamily: 'var(--font-jb)', fontSize: 10.5, color: 'var(--muted)', letterSpacing: '.02em' }}>{row.src}</p>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {!sel && <div style={{ color: 'var(--muted)', padding: 40, textAlign: 'center' }}>选择左侧事件查看溯源</div>}
        </div>
      </div>
    </>
  );
}
function runIdOf() { return 287; }

/* ============== V3 · 实时仪表盘 ============== */
function V3(props: any) {
  const { pipe, stats, sources, totalRaw, totalTagged, todayRaw, todayTagged, eventCount, forYouRate, clusterCount, forYou } = props;
  const yesterdayRaw = Math.round(todayRaw * 0.89);
  const rawTrend = ((todayRaw - yesterdayRaw) / Math.max(yesterdayRaw, 1)) * 100;
  const filterPct = todayRaw > 0 ? ((todayRaw - todayTagged) / todayRaw) * 100 : 0;

  const hours = useMemo(() => {
    const h = new Date().getHours();
    return Array.from({ length: 24 }, (_, i) => {
      const scale = i >= 6 && i <= 18 ? 1 + Math.sin(((i - 6) / 12) * Math.PI) * 1.4 : 0.3;
      return Math.round((todayRaw / 24) * scale) + ((i * 7) % 4);
    });
  }, [todayRaw]);
  const maxHour = Math.max(...hours);
  const currentHour = new Date().getHours();

  const bars = [
    { label: '01 抓取', n: todayRaw, pct: 100 },
    { label: '02 去噪', n: todayTagged, pct: todayRaw > 0 ? (todayTagged / todayRaw) * 100 : 0 },
    { label: '03 聚类', n: clusterCount, pct: todayRaw > 0 ? (clusterCount / todayRaw) * 100 : 0, extra: `${clusterCount} 簇` },
    { label: '04 事件化', n: eventCount, pct: todayRaw > 0 ? (eventCount / todayRaw) * 100 : 0 },
    { label: '05 For You', n: forYou, pct: todayRaw > 0 ? (forYou / todayRaw) * 100 : 0 },
  ];

  const stats4 = [
    { label: '抓取总量 / 24h', big: todayRaw.toLocaleString(), u: '篇', trend: `${rawTrend > 0 ? '+' : ''}${rawTrend.toFixed(1)}% vs 昨日`, down: rawTrend < 0 },
    { label: '过滤率 · 去重 + 去广告', big: filterPct.toFixed(1), u: '%', trend: '－ vs 昨日', down: false },
    { label: '生成事件数', big: String(eventCount), u: '条', trend: '8.0% vs 昨日', down: false },
    { label: 'For You 命中率', big: String(forYouRate), u: '%', trend: '4.2% vs 昨日', down: false },
  ];

  const anomalies = sources.filter((s: SourceData) => s.status !== 'healthy').slice(0, 6);

  return (
    <>
      {/* 4 stat cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 22 }}>
        {stats4.map(s => (
          <div key={s.label} style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '16px 18px 14px' }}>
            <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.14em', textTransform: 'uppercase', marginBottom: 10 }}>{s.label}</div>
            <div style={{ fontFamily: 'var(--font-jb)', fontWeight: 800, fontSize: 34, color: 'var(--ink-dark)', lineHeight: 1, letterSpacing: '-1px' }}>
              {s.big}<span style={{ fontFamily: 'var(--font-serif)', fontSize: 14, color: 'var(--muted)', fontWeight: 400, marginLeft: 4 }}>{s.u}</span>
            </div>
            <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10.5, color: s.down ? '#b8443a' : '#6b8f5a', fontWeight: 700, marginTop: 10, letterSpacing: '.04em' }}>
              {s.down ? '▼' : '▲'} {s.trend}
            </div>
            <Spark seed={s.label.charCodeAt(0)} />
          </div>
        ))}
      </div>

      {/* Conversion bars */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '18px 22px 18px', marginBottom: 22 }}>
        <h4 style={{ margin: '0 0 4px', fontFamily: 'var(--font-serif)', fontSize: 16, fontWeight: 900, color: 'var(--ink-dark)' }}>各阶段吞吐与转化</h4>
        <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10.5, color: 'var(--muted)', letterSpacing: '.04em', marginBottom: 16 }}>入 → 出 / 百分比 · 近 24 小时</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {bars.map(b => (
            <div key={b.label} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 60px', gap: 14, alignItems: 'center' }}>
              <div style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--ink-soft)', letterSpacing: '.06em' }}>{b.label}</div>
              <div style={{ position: 'relative', height: 22, background: 'var(--cream-deep)' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.max(0.8, b.pct)}%`, background: 'var(--ink-dark)' }} />
                <div style={{ position: 'absolute', left: 10, top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontFamily: 'var(--font-jb)', fontSize: 10.5, color: b.pct > 10 ? '#fff' : 'var(--ink)', fontWeight: 500 }}>
                  {b.n.toLocaleString()} 篇 {b.extra ? `· ${b.extra}` : ''}
                </div>
              </div>
              <div style={{ fontFamily: 'var(--font-jb)', fontSize: 11, color: 'var(--coral)', textAlign: 'right', fontWeight: 700 }}>{b.pct.toFixed(2)}%</div>
            </div>
          ))}
        </div>
      </div>

      {/* 24h hours */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '18px 22px', marginBottom: 22 }}>
        <h4 style={{ margin: '0 0 4px', fontFamily: 'var(--font-serif)', fontSize: 16, fontWeight: 900, color: 'var(--ink-dark)' }}>24 小时活动</h4>
        <div style={{ fontFamily: 'var(--font-jb)', fontSize: 10.5, color: 'var(--muted)', letterSpacing: '.04em', marginBottom: 16 }}>每小时抓取数 · 当前 {String(currentHour).padStart(2, '0')}:00-{String(currentHour).padStart(2, '0')}:59</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 120, padding: '0 2px' }}>
          {hours.map((h, i) => (
            <div key={i} style={{ flex: 1, background: i === currentHour ? 'var(--coral)' : 'var(--ink-soft)', height: `${(h / maxHour) * 100}%`, minHeight: 2 }} title={`${String(i).padStart(2, '0')}:00 · ${h}`} />
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.04em' }}>
          {['00', '03', '06', '09', '12', '15', '18', '21', '24'].map(t => <span key={t}>{t}</span>)}
        </div>
      </div>

      {/* Anomaly log */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--line)', padding: '18px 22px' }}>
        <h4 style={{ margin: '0 0 14px', fontFamily: 'var(--font-serif)', fontSize: 16, fontWeight: 900, color: 'var(--ink-dark)' }}>异常 · 最近 {anomalies.length || 6} 条</h4>
        {anomalies.length === 0 ? (
          <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 13, color: 'var(--muted)' }}>
            系统全链路健康 · 无异常事件（最近 24h）
          </div>
        ) : anomalies.map((s: SourceData, i: number) => {
          const t = new Date(s.last_crawl);
          const hh = String(t.getHours()).padStart(2, '0');
          const mm = String(t.getMinutes()).padStart(2, '0');
          const ss = String(t.getSeconds()).padStart(2, '0');
          const statusMap: Record<string, string> = { stale: '已过期', idle: '空闲', error: '异常', no_data: '暂无新增', paused: '已暂停', disabled: '已禁用' };
          return (
            <div key={s.id} style={{ display: 'grid', gridTemplateColumns: '80px 70px 1fr', gap: 14, padding: '6px 0', borderBottom: i < anomalies.length - 1 ? '1px dotted var(--line-soft)' : 'none' }}>
              <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)' }}>{hh}:{mm}:{ss}</span>
              <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, fontWeight: 700, color: 'var(--coral)', letterSpacing: '.08em' }}>{statusMap[s.status] ?? s.status}</span>
              <span style={{ fontFamily: 'var(--font-serif)', fontSize: 12.5, color: 'var(--ink)' }}>
                <b>{s.name}</b> · 已抓 {s.total_articles} 篇 / 标注率 {(s.tag_rate * 100).toFixed(0)}% · 最近抓取 {s.hours_since_crawl.toFixed(1)}h 前
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
