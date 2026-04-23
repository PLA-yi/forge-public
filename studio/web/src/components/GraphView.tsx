'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { forceCollide, forceManyBody, forceX, forceY } from 'd3-force';
import LoadingNebula from './LoadingNebula';

const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false });

interface GraphNode {
  id: string;
  title: string;
  tags?: string[];
  source_id?: string;
  category?: string;
  importance_score?: number;
  cluster_id: number;
  url?: string;
  published_at?: string | null;
  x?: number; y?: number;
}

interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  kind?: string;
  label?: string;
}

// Force-graph 运行时派生类型
interface SimNode extends GraphNode {
  val: number;
  color: string;
}
interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  weight: number;
  kind?: string;
  label?: string;
}

interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  cluster_summaries?: Record<string, string>;
  stats?: Record<string, number>;
}

// P1-5: 抽出 link endpoint 工具，不再重复 typeof === 'object' 判断
function linkEnds(l: SimLink): [string, string] {
  const s = typeof l.source === 'object' ? l.source.id : l.source;
  const t = typeof l.target === 'object' ? l.target.id : l.target;
  return [s, t];
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001/api/v1';

// 编辑部风配色：米白底 + 深墨文字 + coral/gold/jade 三主色
// 和 globals.css 的设计 tokens 保持一致
const CLUSTER_PALETTE = [
  '#c75c3a', // coral 主色
  '#1a2332', // 深墨
  '#c49656', // gold
  '#4a8976', // jade 墨绿
  '#6b7fa0', // 灰蓝
  '#8e6bb0', // 紫
  '#b88c5e', // 棕黄
  '#5e9bb8', // 青
  '#b8645e', // 赭红
  '#7e8ea0', // 烟灰
  '#a88a56', // 深金
  '#5e8e7e', // 灰绿
  '#8e5e7a', // 酒红
  '#a06b4a', // 砖红
  '#6e8a5e', // 苔绿
];

const RELATION_COLORS: Record<string, string> = {
  延续报道: '#c75c3a',
  补充细节: '#6b7fa0',
  反驳观点: '#8e5e7a',
  不同角度: '#c49656',
  同一事件: '#4a8976',
  相关: 'rgba(138,143,150,0.32)',
};

type Preset = 'sparse' | 'balanced' | 'dense';
const PRESETS: Record<Preset, { threshold: number; top_k: number }> = {
  sparse:   { threshold: 0.72, top_k: 2 },
  balanced: { threshold: 0.65, top_k: 3 },
  dense:    { threshold: 0.58, top_k: 5 },
};

function formatTime(ts?: string | null): string {
  if (!ts) return '';
  try {
    const t = new Date(ts);
    const now = new Date();
    const diffH = (now.getTime() - t.getTime()) / 3_600_000;
    if (diffH < 1) return `${Math.max(1, Math.floor(diffH * 60))} 分钟前`;
    if (diffH < 24) return `${Math.floor(diffH)} 小时前`;
    return `${Math.floor(diffH / 24)} 天前`;
  } catch { return ''; }
}

export default function GraphView() {
  const [data, setData] = useState<GraphPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [labelsLoading, setLabelsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset>('balanced');
  const [labelEdges, setLabelEdges] = useState(true);
  const [hideOrphans, setHideOrphans] = useState(true);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<any>(null);
  const [size, setSize] = useState({ w: 800, h: 640 });

  const { threshold, top_k } = PRESETS[preset];

  // 两步加载：先秒出无 LLM 标注的骨架图，再异步合并 LLM 标签（不重新布局）
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLabelsLoading(false);
    setError(null);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const since = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const base = new URLSearchParams({
      since, limit: '500',
      threshold: String(threshold), top_k: String(top_k),
      max_labeled: '60',
    });

    const skeletonUrl = `${API_BASE}/graph?${base}&label_edges=false`;
    fetch(skeletonUrl)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((d: GraphPayload) => {
        if (cancelled) return;
        setData(d);
        setLoading(false);
        if (labelEdges) {
          setLabelsLoading(true);
          const labeledUrl = `${API_BASE}/graph?${base}&label_edges=true`;
          fetch(labeledUrl)
            .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
            .then((d2: GraphPayload) => {
              if (cancelled) return;
              // 智能合并：只更新 edges 的 kind/label + 簇摘要；保留 nodes 引用
              // 避免触发 graph useMemo 重算 + force-graph 重新布局
              setData(prev => {
                if (!prev) return d2;
                const edgeMap = new Map(d2.edges.map(e => [`${e.from}::${e.to}`, e]));
                const mergedEdges = prev.edges.map(e => {
                  const fresh = edgeMap.get(`${e.from}::${e.to}`) || edgeMap.get(`${e.to}::${e.from}`);
                  return fresh ? { ...e, kind: fresh.kind, label: fresh.label } : e;
                });
                return {
                  ...prev,
                  edges: mergedEdges,
                  cluster_summaries: d2.cluster_summaries || prev.cluster_summaries,
                  stats: d2.stats,
                };
              });
              setLabelsLoading(false);
            })
            .catch(() => { if (!cancelled) setLabelsLoading(false); });
        }
      })
      .catch(err => {
        if (cancelled) return;
        setError(err.message || '加载失败');
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [threshold, top_k, labelEdges]);

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        const { width, height } = e.contentRect;
        setSize({ w: Math.max(300, width), h: Math.max(300, height) });
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const graph = useMemo(() => {
    if (!data) return { nodes: [] as any[], links: [] as any[] };
    const connectedIds = new Set<string>();
    data.edges.forEach(e => { connectedIds.add(e.from); connectedIds.add(e.to); });
    const nodes = data.nodes
      .filter(n => !hideOrphans || connectedIds.has(n.id))
      .map(n => ({
        ...n,
        val: 3 + (n.importance_score || 0) * 4,
        color: CLUSTER_PALETTE[n.cluster_id % CLUSTER_PALETTE.length],
      }));
    const visible = new Set(nodes.map(n => n.id));
    const links = data.edges
      .filter(e => visible.has(e.from) && visible.has(e.to))
      .map(e => ({ source: e.from, target: e.to, weight: e.weight, kind: e.kind, label: e.label }));
    return { nodes, links };
  }, [data, hideOrphans]);

  const neighborIndex = useMemo(() => {
    const neighbors: Record<string, Set<string>> = {};
    graph.links.forEach((l: any) => {
      const [s, t] = linkEnds(l);
      (neighbors[s] ||= new Set()).add(t);
      (neighbors[t] ||= new Set()).add(s);
    });
    return neighbors;
  }, [graph]);

  const clusterCenters = useMemo(() => {
    const map: Record<number, { x: number; y: number }> = {};
    if (!graph.nodes.length) return map;
    const ids = Array.from(new Set(graph.nodes.map((n: any) => n.cluster_id)));
    const R = 340;
    ids.forEach((cid, i) => {
      const theta = (i / Math.max(ids.length, 1)) * Math.PI * 2;
      map[cid as number] = { x: Math.cos(theta) * R, y: Math.sin(theta) * R };
    });
    return map;
  }, [graph]);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg || graph.nodes.length === 0) return;
    const n = graph.nodes.length;
    const charge = -(240 + Math.min(n, 400) * 1.8);
    fg.d3Force('charge', forceManyBody().strength(charge).distanceMax(1000));
    const linkForce = fg.d3Force('link');
    if (linkForce) linkForce.distance((l: any) => 45 + (1 - Math.min(l.weight || 0.6, 1)) * 70).strength(0.3);
    fg.d3Force('collide', forceCollide((nd: any) => (nd.val || 4) * 1.8 + 8).iterations(2).strength(0.85));
    fg.d3Force('clusterX', forceX((nd: any) => clusterCenters[nd.cluster_id]?.x || 0).strength(0.08));
    fg.d3Force('clusterY', forceY((nd: any) => clusterCenters[nd.cluster_id]?.y || 0).strength(0.08));
    fg.d3Force('center', null);
    fg.d3ReheatSimulation();
  }, [graph, clusterCenters]);

  // P1-4: useCallback 包裹，避免每 render 新建函数
  const focusOnNode = useCallback((id: string) => {
    const fg = fgRef.current;
    if (!fg) return;
    const node = graph.nodes.find((n: SimNode) => n.id === id);
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      setSelectedId(id);
      return;
    }
    try {
      fg.centerAt(node.x, node.y, 700);
      fg.zoom(2.4, 700);
    } catch {}
    setSelectedId(id);
  }, [graph.nodes]);

  const focusOnCluster = useCallback((cid: number) => {
    const fg = fgRef.current;
    if (!fg) return;
    try {
      fg.zoomToFit(700, 80, (n: SimNode) => n.cluster_id === cid);
    } catch {}
    setSelectedId(null);
  }, []);

  // P1-6: hoverId 用 rAF 节流，避免 60fps setState 炸
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverRef = useRef<string | null>(null);
  const throttledSetHover = useCallback((id: string | null) => {
    pendingHoverRef.current = id;
    if (hoverRafRef.current !== null) return;
    hoverRafRef.current = requestAnimationFrame(() => {
      hoverRafRef.current = null;
      setHoverId(pendingHoverRef.current);
    });
  }, []);
  useEffect(() => {
    return () => { if (hoverRafRef.current !== null) cancelAnimationFrame(hoverRafRef.current); };
  }, []);

  const focusId = hoverId || selectedId;
  const focusNode = useMemo(
    () => focusId ? graph.nodes.find((n: any) => n.id === focusId) : null,
    [focusId, graph]
  );
  const focusEdges = focusId
    ? graph.links.filter((l: SimLink) => {
        const [s, t] = linkEnds(l);
        return s === focusId || t === focusId;
      })
    : [];

  const topClusters = useMemo(() => {
    const c: Record<number, number> = {};
    graph.nodes.forEach((n: any) => { c[n.cluster_id] = (c[n.cluster_id] || 0) + 1; });
    const summaries = data?.cluster_summaries || {};
    return Object.entries(c)
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .slice(0, 6)
      .map(([cid, count]) => ({
        cluster_id: Number(cid),
        count,
        color: CLUSTER_PALETTE[Number(cid) % CLUSTER_PALETTE.length],
        summary: summaries[String(cid)] || '',
        samples: graph.nodes
          .filter((n: any) => n.cluster_id === Number(cid))
          .sort((a: any, b: any) => (b.importance_score || 0) - (a.importance_score || 0))
          .slice(0, 3),
      }));
  }, [graph, data]);

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%', minHeight: 720,
    }}>
      {/* ========== HEADER（编辑部风）========== */}
      <div style={{
        display: 'flex', alignItems: 'baseline', gap: 14, marginBottom: 14,
        paddingBottom: 12, borderBottom: '1.5px solid var(--ink)',
      }}>
        <h2 style={{
          fontFamily: 'var(--font-serif)', fontSize: 26, fontWeight: 900,
          color: 'var(--ink)', margin: 0, letterSpacing: '.02em',
        }}>信息关系</h2>
        <span style={{
          fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--coral)',
          letterSpacing: '.2em', fontWeight: 700,
        }}>AI · SEMANTIC GRAPH</span>
        <span style={{ flex: 1 }} />
        {data?.stats && (
          <div style={{ display: 'flex', gap: 22, fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.08em' }}>
            <span><b style={{ color: 'var(--ink)', fontSize: 15, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, marginRight: 4 }}>{data.stats.articles}</b>文章</span>
            <span><b style={{ color: 'var(--coral)', fontSize: 15, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, marginRight: 4 }}>{data.stats.edges}</b>关系</span>
            <span><b style={{ color: 'var(--gold, #c49656)', fontSize: 15, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, marginRight: 4 }}>{data.stats.clusters}</b>主题簇</span>
          </div>
        )}
      </div>

      {/* ========== TOOLBAR ========== */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14,
        fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)',
        flexWrap: 'wrap',
      }}>
        <span style={{ letterSpacing: '.12em' }}>密度</span>
        <div style={{ display: 'flex', background: 'var(--bg-card)', border: '1px solid var(--line)' }}>
          {(['sparse', 'balanced', 'dense'] as Preset[]).map(p => (
            <button key={p} onClick={() => setPreset(p)}
              style={{
                padding: '7px 16px',
                background: preset === p ? 'var(--ink)' : 'transparent',
                color: preset === p ? 'var(--cream, #faf8f5)' : 'var(--ink-soft)',
                border: 'none', borderRight: p !== 'dense' ? '1px solid var(--line)' : 'none',
                fontFamily: 'var(--font-jb)', fontSize: 10, letterSpacing: '.15em',
                fontWeight: preset === p ? 700 : 500, cursor: 'pointer',
                transition: 'all .15s',
              }}>
              {p === 'sparse' ? '稀疏' : p === 'balanced' ? '平衡' : '密集'}
            </button>
          ))}
        </div>

        <span style={{ marginLeft: 16, letterSpacing: '.12em' }}>选项</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: labelEdges ? 'var(--ink)' : 'var(--muted)' }}>
          <input type="checkbox" checked={labelEdges} onChange={e => setLabelEdges(e.target.checked)}
            style={{ accentColor: 'var(--coral)' }} />
          AI 关系标注
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: hideOrphans ? 'var(--ink)' : 'var(--muted)' }}>
          <input type="checkbox" checked={hideOrphans} onChange={e => setHideOrphans(e.target.checked)}
            style={{ accentColor: 'var(--coral)' }} />
          隐藏孤立
        </label>

        <span style={{ flex: 1 }} />

        <div style={{ display: 'flex', gap: 12, fontSize: 9, letterSpacing: '.06em' }}>
          {Object.entries(RELATION_COLORS).filter(([k]) => k !== '相关').map(([k, c]) => (
            <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ display: 'inline-block', width: 14, height: 2, background: c }} />
              <span style={{ color: 'var(--ink-soft)' }}>{k}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ========== MAIN: Canvas + Inspector ========== */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 14, flex: 1, minHeight: 0 }}>
        {/* Canvas — 编辑部米色卡片 */}
        <div ref={containerRef} style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--line)',
          position: 'relative', overflow: 'hidden',
        }}>
          {loading && (
            <>
              {/* 星云流动背景 */}
              <LoadingNebula width={size.w} height={size.h} />
              {/* 中央文案（叠在星云上） */}
              <div style={{
                position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 10, pointerEvents: 'none',
              }}>
                <div style={{
                  padding: '18px 28px',
                  background: 'rgba(255,255,255,0.82)',
                  backdropFilter: 'blur(6px)',
                  border: '1px solid var(--line)',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[0, 1, 2].map(i => (
                      <span key={i} style={{
                        width: 6, height: 6, borderRadius: '50%', background: 'var(--coral)',
                        animation: `fg-pulse 1.4s ${i * 0.2}s infinite ease-in-out`, display: 'inline-block',
                      }} />
                    ))}
                  </div>
                  <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', color: 'var(--ink)', fontSize: 14 }}>
                    正在生成语义网络
                  </span>
                  <span style={{ fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', letterSpacing: '.14em' }}>
                    EMBEDDING · ~10s
                  </span>
                </div>
              </div>
            </>
          )}
          {error && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--coral)', fontFamily: 'var(--font-serif)', fontStyle: 'italic' }}>
              加载失败：{error}
            </div>
          )}
          {!loading && !error && data && graph.nodes.length === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'var(--font-serif)', fontStyle: 'italic', color: 'var(--muted)' }}>
              没有关系边——切换到"密集"档再试
            </div>
          )}
          {!loading && !error && graph.nodes.length > 0 && (
            <ForceGraph2D
              ref={fgRef}
              graphData={graph as any}
              width={size.w}
              height={size.h}
              backgroundColor="#ffffff"
              nodeRelSize={4}
              d3AlphaDecay={0.032}
              d3VelocityDecay={0.4}
              warmupTicks={30}
              cooldownTicks={180}
              linkColor={(l: SimLink) => {
                const k = l.kind || '相关';
                const base = RELATION_COLORS[k] || RELATION_COLORS['相关'];
                const [s, t] = linkEnds(l);
                if (focusId) {
                  return (s === focusId || t === focusId) ? base : 'rgba(138,143,150,0.08)';
                }
                return base.startsWith('rgba') ? base : base + 'aa';
              }}
              linkWidth={(l: SimLink) => {
                const base = 0.6 + (l.weight || 0.6) * 1.4;
                const [s, t] = linkEnds(l);
                return focusId && (s === focusId || t === focusId) ? base + 1.6 : base;
              }}
              linkCanvasObjectMode={() => 'after'}
              linkCanvasObject={(link: any, ctx: CanvasRenderingContext2D, scale: number) => {
                const kind = link.kind;
                if (!kind || kind === '相关') return;
                const src = link.source, tgt = link.target;
                if (!src || !tgt || typeof src !== 'object' || typeof tgt !== 'object') return;
                const sx = src.x, sy = src.y, tx = tgt.x, ty = tgt.y;
                if (![sx, sy, tx, ty].every(Number.isFinite)) return;

                const sid = src.id, tid = tgt.id;
                const isFocusEdge = focusId && (sid === focusId || tid === focusId);
                const weight = link.weight || 0.6;

                // 分级展示——scale < 0.8 一律隐藏（除非 focus）
                let show = false;
                if (isFocusEdge && scale >= 0.5) show = true;
                else if (scale < 0.8) show = false;
                else if (scale >= 2.5) show = true;
                else if (scale >= 1.5 && weight > 0.7) show = true;
                else if (scale >= 1.0 && weight > 0.82) show = true;

                if (!show) return;

                const mx = (sx + tx) / 2;
                const my = (sy + ty) / 2;
                let angle = Math.atan2(ty - sy, tx - sx);
                if (angle > Math.PI / 2) angle -= Math.PI;
                if (angle < -Math.PI / 2) angle += Math.PI;

                // 边字号 cap 12px，不允许反比暴涨
                const fontSize = Math.min(10 / scale, 12);
                ctx.font = `${fontSize}px var(--font-jb), JetBrains Mono, monospace`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';

                const metrics = ctx.measureText(kind);
                const padX = 5 / scale;
                const padY = 2.5 / scale;
                const bgW = metrics.width + padX * 2;
                const bgH = fontSize + padY * 2;

                const color = RELATION_COLORS[kind] || '#8a8f96';

                ctx.save();
                ctx.translate(mx, my);
                ctx.rotate(angle);
                // 白色底衬遮住线段
                ctx.fillStyle = 'rgba(255,255,255,0.94)';
                ctx.fillRect(-bgW / 2, -bgH / 2, bgW, bgH);
                // 细边框用关系色
                ctx.strokeStyle = color;
                ctx.lineWidth = 0.6 / scale;
                ctx.strokeRect(-bgW / 2, -bgH / 2, bgW, bgH);
                // 文字
                ctx.fillStyle = color;
                ctx.fillText(kind, 0, 0);
                ctx.restore();
              }}
              onNodeHover={(n: SimNode | null) => throttledSetHover(n ? n.id : null)}
              onNodeClick={(n: any) => setSelectedId(n?.id || null)}
              onBackgroundClick={() => setSelectedId(null)}
              nodeCanvasObject={(node: any, ctx: CanvasRenderingContext2D, scale: number) => {
                const r = node.val || 4;
                if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || !Number.isFinite(r) || r <= 0) return;
                const isFocused = focusId === node.id;
                const isNeighbor = focusId && neighborIndex[focusId]?.has(node.id);
                const dim = focusId && !isFocused && !isNeighbor;

                // 节点：实心圆
                ctx.beginPath();
                ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
                ctx.fillStyle = dim ? (node.color + '33') : node.color;
                ctx.fill();

                // 深墨细边框：只在 scale≥1.2 时画（缩小状态下每节点描边 = 主要卡顿源）
                if (!dim && scale >= 1.2) {
                  ctx.strokeStyle = '#1a2332';
                  ctx.lineWidth = 0.8 / scale;
                  ctx.stroke();
                }

                // Focus 节点：coral 外环 + 白描边（浅底高对比）
                if (isFocused) {
                  ctx.beginPath();
                  ctx.arc(node.x, node.y, r + 4, 0, 2 * Math.PI);
                  ctx.strokeStyle = '#c75c3a';
                  ctx.lineWidth = 2;
                  ctx.stroke();
                }

                // 分级标签显示——scale 过小时必须全隐，防止字反比暴涨糊屏
                // scale < 0.6 : 只 focus 显示，其它全隐
                // ≥ 0.6 : focus + 极重要 (>0.90)
                // ≥ 1.0 : + 高重要 (>0.75)
                // ≥ 1.5 : + 中重要 (>0.55)
                // ≥ 2.2 : + 一般 (>0.3)
                // ≥ 3.0 : 全部
                const imp = node.importance_score || 0;
                let labelThis = false;
                if (isFocused) labelThis = true;
                else if (scale < 0.6) labelThis = false;
                else if (scale >= 3.0) labelThis = true;
                else if (scale >= 2.2 && imp > 0.3) labelThis = true;
                else if (scale >= 1.5 && imp > 0.55) labelThis = true;
                else if (scale >= 1.0 && imp > 0.75) labelThis = true;
                else if (scale >= 0.6 && imp > 0.90) labelThis = true;

                if (labelThis && !dim) {
                  const maxLen = scale >= 2.5 ? 42 : scale >= 1.5 ? 30 : 22;
                  const title = node.title || '';
                  const text = title.length > maxLen ? title.slice(0, maxLen) + '…' : title;

                  // 字号 cap：最大 14px（防 scale < 1 时字暴涨）
                  const fontSize = Math.min(12 / scale, 14);
                  ctx.font = `${fontSize}px "Noto Serif SC", "Songti SC", serif`;
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'top';

                  if (scale >= 1.2) {
                    const metrics = ctx.measureText(text);
                    const padX = 4 / scale;
                    const padY = 2 / scale;
                    const bgW = metrics.width + padX * 2;
                    const bgH = fontSize + padY * 2;
                    ctx.fillStyle = 'rgba(255,255,255,0.88)';
                    ctx.fillRect(node.x - bgW / 2, node.y + r + 3, bgW, bgH);
                  }

                  ctx.fillStyle = isFocused ? '#c75c3a' : '#1a2332';
                  ctx.fillText(text, node.x, node.y + r + 4 + (scale >= 1.2 ? 2 / scale : 0));
                }
              }}
              nodePointerAreaPaint={(node: any, color: string, ctx: CanvasRenderingContext2D) => {
                const r = (node.val || 4) + 4;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
                ctx.fill();
              }}
              onEngineStop={() => { try { fgRef.current?.zoomToFit(500, 60); } catch {} }}
            />
          )}

          {data?.stats?.t_embed_s !== undefined && !loading && (
            <div style={{
              position: 'absolute', bottom: 10, right: 14,
              fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--muted)', letterSpacing: '.08em',
            }}>
              embed {data.stats.t_embed_s}s · label {data.stats.t_label_s}s
            </div>
          )}

          {/* 后台 LLM 标注中 · 不阻塞画布，右上角小提示 */}
          {labelsLoading && (
            <div style={{
              position: 'absolute', top: 12, right: 14,
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '6px 12px', background: 'rgba(255,255,255,0.92)',
              border: '1px solid var(--line)',
              fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--coral)',
              letterSpacing: '.1em', fontWeight: 700,
            }}>
              <span style={{
                width: 6, height: 6, borderRadius: '50%', background: 'var(--coral)',
                animation: 'fg-pulse 1.2s infinite ease-in-out',
              }} />
              AI 关系标注中
            </div>
          )}
        </div>

        {/* ========== Inspector Panel（白卡编辑部风）========== */}
        <aside style={{
          background: 'var(--bg-card)', border: '1px solid var(--line)',
          padding: '18px 18px', overflow: 'auto',
          display: 'flex', flexDirection: 'column', gap: 14,
        }}>
          {focusNode ? (
            <>
              <div>
                <div style={{
                  fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--coral)',
                  letterSpacing: '.2em', fontWeight: 700, marginBottom: 8,
                }}>{focusId === selectedId ? 'SELECTED' : 'HOVER'} · 节点详情</div>
                <h3 style={{
                  fontFamily: 'var(--font-serif)', fontSize: 17, fontWeight: 700,
                  color: 'var(--ink)', margin: 0, lineHeight: 1.35,
                }}>{focusNode.title}</h3>
              </div>

              <div style={{ display: 'flex', gap: 16, fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--ink-soft)' }}>
                {focusNode.source_id && (
                  <span><span style={{ color: 'var(--muted)' }}>来源</span> <b style={{ color: 'var(--ink)' }}>{focusNode.source_id.toUpperCase()}</b></span>
                )}
                {formatTime(focusNode.published_at) && (
                  <span><span style={{ color: 'var(--muted)' }}>时间</span> <b style={{ color: 'var(--ink)' }}>{formatTime(focusNode.published_at)}</b></span>
                )}
              </div>

              {typeof focusNode.importance_score === 'number' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-jb)', fontSize: 10, color: 'var(--muted)', marginBottom: 4, letterSpacing: '.12em' }}>
                    <span>HEAT</span>
                    <span style={{ color: 'var(--ink)', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, fontSize: 13 }}>
                      {(focusNode.importance_score * 10).toFixed(1)}
                    </span>
                  </div>
                  <div style={{ height: 3, background: 'var(--line)', position: 'relative' }}>
                    <div style={{
                      position: 'absolute', inset: 0, right: 'auto',
                      width: `${Math.round(focusNode.importance_score * 100)}%`,
                      background: 'var(--coral)',
                    }} />
                  </div>
                </div>
              )}

              {focusNode.tags && focusNode.tags.length > 0 && (
                <div>
                  <div style={{ fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--muted)', letterSpacing: '.12em', marginBottom: 6 }}>TAGS</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {focusNode.tags.map(t => (
                      <span key={t} style={{
                        padding: '3px 8px', background: 'var(--coral-wash)',
                        color: 'var(--coral)', fontFamily: 'var(--font-jb)', fontSize: 10,
                        letterSpacing: '.02em',
                      }}>{t}</span>
                    ))}
                  </div>
                </div>
              )}

              {focusEdges.length > 0 && (
                <div>
                  <div style={{ fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--muted)', letterSpacing: '.12em', marginBottom: 8 }}>
                    RELATED · {focusEdges.length}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {focusEdges.slice(0, 8).map((e: any, i: number) => {
                      const [eSrc, eTgt] = linkEnds(e);
                      const otherId = eSrc === focusId ? eTgt : eSrc;
                      const other = graph.nodes.find((n: any) => n.id === otherId);
                      if (!other) return null;
                      const relColor = RELATION_COLORS[e.kind || '相关'];
                      return (
                        <div key={i} style={{
                          padding: '8px 10px',
                          background: 'var(--cream-deep, #f0ebe0)',
                          borderLeft: `2px solid ${relColor}`, cursor: 'pointer',
                        }} onClick={() => focusOnNode(other.id)}>
                          <div style={{
                            fontFamily: 'var(--font-jb)', fontSize: 9, color: relColor,
                            letterSpacing: '.12em', marginBottom: 3, fontWeight: 700,
                          }}>
                            {e.kind || '相关'} · {(e.weight * 100).toFixed(0)}%
                          </div>
                          <div style={{
                            fontFamily: 'var(--font-serif)', fontSize: 12, color: 'var(--ink)',
                            lineHeight: 1.45,
                          }}>
                            {(other.title || '').slice(0, 50)}
                            {(other.title || '').length > 50 && '…'}
                          </div>
                          {e.label && (
                            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 3, fontStyle: 'italic' }}>
                              {e.label}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {focusNode.url && (
                <button
                  onClick={() => window.open(focusNode.url, '_blank')}
                  style={{
                    marginTop: 'auto', padding: '10px 14px',
                    background: 'var(--ink)', color: 'var(--cream, #faf8f5)', border: 'none',
                    fontFamily: 'var(--font-jb)', fontSize: 11, letterSpacing: '.15em',
                    fontWeight: 700, cursor: 'pointer',
                  }}>
                  打开原文 →
                </button>
              )}
            </>
          ) : (
            <>
              <div>
                <div style={{
                  fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--coral)',
                  letterSpacing: '.2em', fontWeight: 700, marginBottom: 8,
                }}>OVERVIEW · 整图概览</div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 17, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>
                  今日信息网络
                </h3>
                <p style={{ fontSize: 12, color: 'var(--ink-soft)', lineHeight: 1.6, marginTop: 8 }}>
                  悬停任一节点可查看详情。相同颜色表示同一主题簇，连线为 AI 识别的语义关系。
                </p>
              </div>

              {topClusters.length > 0 && (
                <div>
                  <div style={{ fontFamily: 'var(--font-jb)', fontSize: 9, color: 'var(--muted)', letterSpacing: '.12em', marginBottom: 8 }}>
                    TOP 主题簇
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {topClusters.map(c => (
                      <div key={c.cluster_id}
                        onClick={() => focusOnCluster(c.cluster_id)}
                        style={{
                          padding: '10px 12px',
                          background: 'var(--cream-deep, #f0ebe0)',
                          borderLeft: `3px solid ${c.color}`,
                          cursor: 'pointer',
                          transition: 'background .15s',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = '#e8e1d2'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--cream-deep, #f0ebe0)'; }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                          <span style={{ color: c.color, fontFamily: 'var(--font-jb)', fontSize: 10, fontWeight: 700, letterSpacing: '.1em' }}>
                            簇 #{c.cluster_id}
                          </span>
                          <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 900, color: 'var(--ink)', fontSize: 15 }}>
                            {c.count as number}
                          </span>
                        </div>
                        {c.summary && (
                          <div style={{
                            fontFamily: 'var(--font-serif)', fontSize: 13, fontWeight: 700,
                            color: 'var(--ink)', lineHeight: 1.4, margin: '2px 0 6px',
                          }}>
                            {c.summary}
                          </div>
                        )}
                        {c.samples.slice(0, 2).map((s: any) => (
                          <div key={s.id}
                            onClick={(e) => { e.stopPropagation(); focusOnNode(s.id); }}
                            style={{ fontSize: 11, color: 'var(--ink-soft)', lineHeight: 1.4, marginTop: 3, cursor: 'pointer', fontFamily: 'var(--font-serif)' }}>
                            · {(s.title || '').slice(0, 36)}{(s.title || '').length > 36 && '…'}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      <style jsx global>{`
        @keyframes fg-pulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.2); }
        }
      `}</style>
    </div>
  );
}
