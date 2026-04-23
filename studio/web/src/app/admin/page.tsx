'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const S = {
  bg: '#f7f5f2', navy: '#1a2332', gray: '#6b7280', coral: '#c75c3a',
  border: '#e5e2dc', card: '#fff', accent: '#1e293b', green: '#2d5a3d',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001/api/v1';
const fmt = (n: number) => n.toLocaleString();
const pct = (n: number) => `${n}%`;

function Stat({ label, value, sub, color }: { label: string; value: number | string; sub?: string; color?: string }) {
  return (
    <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '18px 22px', flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontFamily: S.serif, fontSize: 28, fontWeight: 700, color: color || S.navy }}>{typeof value === 'number' ? fmt(value) : value}</div>
      {sub && <div style={{ fontSize: 11, color: S.gray, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function Bar({ data, color, labelKey = 'date', valueKey = 'count', height = 80 }: any) {
  if (!data?.length) return <div style={{ color: S.gray, fontSize: 12, fontStyle: 'italic', padding: '20px 0' }}>暂无数据</div>;
  const maxVal = Math.max(1, ...data.map((d: any) => d[valueKey] || 0));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height }}>
      {data.map((d: any, i: number) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
          title={`${d[labelKey]}: ${d[valueKey]}`}>
          <div style={{ fontSize: 8, color, fontWeight: 700, opacity: 0.8 }}>{d[valueKey] > 0 ? d[valueKey] : ''}</div>
          <div style={{ width: '100%', minHeight: 2, height: Math.max(2, ((d[valueKey] || 0) / maxVal) * (height - 20)), background: color, borderRadius: '2px 2px 0 0' }} />
          {data.length <= 14 || i % Math.ceil(data.length / 10) === 0 ? (
            <span style={{ fontSize: 7, color: S.gray, whiteSpace: 'nowrap' }}>{String(d[labelKey]).slice(5)}</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Section({ title, children, extra }: { title: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em' }}>{title}</div>
        {extra}
      </div>
      {children}
    </div>
  );
}

const copyText = (text: string, setCb: (v: string) => void, key: string) => {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    setCb(key); setTimeout(() => setCb(''), 2000);
  } catch {}
};

type Tab = 'overview' | 'users' | 'behaviors' | 'traffic' | 'content' | 'generated' | 'invites' | 'system';

export default function AdminPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>({});
  const [expandedGen, setExpandedGen] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genCount, setGenCount] = useState(5);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const endpoints: Record<string, string> = {
        overview: '/admin/overview',
        users: '/admin/users?limit=100',
        userTrends: '/admin/users/trends?days=30',
        userRoles: '/admin/users/roles',
        userTags: '/admin/users/tags',
        retention: '/admin/users/retention',
        behaviors: '/admin/behaviors?limit=200',
        behaviorTrends: '/admin/behaviors/trends?days=30',
        behaviorHourly: '/admin/behaviors/hourly',
        topArticles: '/admin/behaviors/top-articles?days=7',
        traffic: '/admin/traffic?hours=72',
        content: '/admin/content/overview',
        invites: '/admin/invites?limit=100',
        generated: '/admin/generated?limit=100',
        system: '/admin/system',
      };
      const results: any = {};
      const fetches = Object.entries(endpoints).map(async ([key, path]) => {
        try {
          const r = await fetch(`${API}${path}`);
          results[key] = await r.json();
        } catch { results[key] = null; }
      });
      await Promise.all(fetches);
      setData(results);
    } catch {} finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const ov = data.overview;
  const TABS: { key: Tab; label: string }[] = [
    { key: 'overview', label: '数据概览' },
    { key: 'users', label: '用户分析' },
    { key: 'behaviors', label: '行为追踪' },
    { key: 'traffic', label: '访问流量' },
    { key: 'content', label: '内容数据' },
    { key: 'generated', label: 'AI 生成' },
    { key: 'invites', label: '邀请码' },
    { key: 'system', label: '系统监控' },
  ];

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, color: S.navy }}>
      {/* Header */}
      <header style={{ background: S.accent, color: '#fff', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <svg width="20" height="20" viewBox="0 0 32 32" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="square"><rect x="2" y="2" width="28" height="28" rx="2"/><path d="M9 22V10h10M9 16h8" fill="none"/><line x1="22" y1="10" x2="22" y2="22"/></svg>
          <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 16, letterSpacing: 3 }}>FORGE</span>
          <span style={{ fontSize: 11, opacity: 0.5, letterSpacing: '0.1em' }}>ADMIN</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={load} style={{ padding: '5px 14px', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>刷新数据</button>
          <button onClick={() => router.push('/')} style={{ padding: '5px 14px', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>返回前台</button>
        </div>
      </header>

      {/* Tabs */}
      <div style={{ borderBottom: `1px solid ${S.border}`, padding: '0 32px', background: S.bg }}>
        <div style={{ display: 'flex', gap: 0 }}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} style={{
              padding: '12px 20px', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: tab === t.key ? 700 : 400, color: tab === t.key ? S.navy : S.gray,
              borderBottom: tab === t.key ? `2px solid ${S.navy}` : '2px solid transparent',
            }}>{t.label}</button>
          ))}
        </div>
      </div>

      <main style={{ maxWidth: 1200, margin: '0 auto', padding: '28px 24px' }}>
        {loading ? <div style={{ textAlign: 'center', padding: 60, color: S.gray }}>加载中...</div> :

        /* ═══ OVERVIEW ═══ */
        tab === 'overview' ? (<>
          <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 16px' }}>核心指标</h2>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="注册用户" value={ov?.users?.total || 0} sub={`今日+${ov?.users?.today || 0} 昨日+${ov?.users?.yesterday || 0}`} />
            <Stat label="本周新增" value={ov?.users?.this_week || 0} sub={`本月 ${ov?.users?.this_month || 0}`} />
            <Stat label="DAU / WAU / MAU" value={`${ov?.active?.dau || 0} / ${ov?.active?.wau || 0} / ${ov?.active?.mau || 0}`} sub={`DAU率 ${ov?.active?.dau_rate || 0}%`} />
            <Stat label="今日操作" value={ov?.actions?.today || 0} sub={`累计 ${ov?.actions?.total || 0}`} />
          </div>
          <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
            <Stat label="邀请码转化率" value={pct(ov?.invites?.conversion || 0)} sub={`已用 ${ov?.invites?.used || 0} / 总 ${ov?.invites?.total || 0}`} color={S.coral} />
            <Stat label="收藏数" value={ov?.engagement?.bookmarks || 0} />
            <Stat label="笔记本" value={ov?.engagement?.notebooks || 0} />
            <Stat label="AI 生成" value={ov?.engagement?.generated || 0} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Section title="30 天注册趋势">
              <Bar data={data.userTrends?.days} color={S.navy} labelKey="date" valueKey="new" />
            </Section>
            <Section title="30 天活跃用户">
              <Bar data={data.behaviorTrends?.days} color={S.green} labelKey="date" valueKey="users" />
            </Section>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Section title="用户角色分布">
              {(data.userRoles?.roles || []).map((r: any) => (
                <div key={r.role} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 12 }}>
                  <span>{r.role}</span>
                  <span style={{ fontWeight: 700 }}>{r.count}</span>
                </div>
              ))}
            </Section>
            <Section title="热门兴趣标签 Top 10">
              {(data.userTags?.tags || []).slice(0, 10).map((t: any, i: number) => (
                <div key={t.tag} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 12 }}>
                  <span><span style={{ color: i < 3 ? S.coral : S.gray, fontWeight: 700, marginRight: 6 }}>{i + 1}</span>{t.tag}</span>
                  <span style={{ fontWeight: 700 }}>{t.count}</span>
                </div>
              ))}
            </Section>
            <Section title="使用时段分布（24h）">
              <Bar data={data.behaviorHourly?.hours} color={S.coral} labelKey="hour" valueKey="count" height={60} />
            </Section>
          </div>
        </>) :

        /* ═══ USERS ═══ */
        tab === 'users' ? (<>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16, marginBottom: 16 }}>
            <Section title="注册趋势（累计 + 每日新增）">
              <Bar data={data.userTrends?.days} color={S.navy} labelKey="date" valueKey="new" height={100} />
              <div style={{ fontSize: 11, color: S.gray, marginTop: 8, textAlign: 'right' }}>
                累计 {data.userTrends?.days?.slice(-1)[0]?.total || 0} 人
              </div>
            </Section>
            <div>
              <Section title="角色分布">
                {(data.userRoles?.roles || []).map((r: any) => {
                  const total = (data.userRoles?.roles || []).reduce((s: number, x: any) => s + x.count, 0);
                  return (
                    <div key={r.role} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                        <span>{r.role}</span><span style={{ fontWeight: 700 }}>{r.count} ({Math.round(r.count / Math.max(total, 1) * 100)}%)</span>
                      </div>
                      <div style={{ height: 4, background: S.border }}><div style={{ height: 4, background: S.navy, width: `${r.count / Math.max(total, 1) * 100}%` }} /></div>
                    </div>
                  );
                })}
              </Section>
            </div>
          </div>

          {/* Overall Retention */}
          {data.retention?.overall && (
            <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
              {['D1', 'D2', 'D3', 'D7', 'D14', 'D30'].map(d => {
                const r = data.retention.overall[d];
                return <Stat key={d} label={`${d} 留存`}
                  value={r ? `${r.rate}%` : '-'}
                  sub={r ? `${r.retained}/${r.eligible} 人` : '数据不足'}
                  color={r?.rate > 20 ? S.green : r?.rate > 0 ? S.coral : S.gray} />;
              })}
            </div>
          )}

          {/* Daily Cohort Retention */}
          {data.retention?.cohorts?.length > 0 && (
            <Section title="逐日留存明细（最近 14 天注册用户）">
              <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                <thead><tr style={{ borderBottom: `2px solid ${S.border}` }}>
                  <th style={{ padding: 8, textAlign: 'left', color: S.gray, fontSize: 10 }}>注册日</th>
                  <th style={{ padding: 8, textAlign: 'left', color: S.gray, fontSize: 10 }}>人数</th>
                  {['D1 次日', 'D2 二日', 'D3 三日', 'D7 七日', 'D14 两周', 'D30 月'].map(h => (
                    <th key={h} style={{ padding: 8, textAlign: 'center', color: S.gray, fontSize: 10 }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>{(data.retention?.cohorts || []).map((c: any) => (
                  <tr key={c.date} style={{ borderBottom: `1px solid ${S.border}` }}>
                    <td style={{ padding: 8, fontWeight: 600, fontSize: 11 }}>{c.date?.slice(5)}</td>
                    <td style={{ padding: 8, fontFamily: S.serif, fontWeight: 700 }}>{c.size}</td>
                    {['D1', 'D2', 'D3', 'D7', 'D14', 'D30'].map(d => {
                      const r = c.retention?.[d];
                      if (r === null || r === undefined) return <td key={d} style={{ padding: 8, textAlign: 'center', color: '#ddd' }}>-</td>;
                      const bg = r.rate > 50 ? 0.4 : r.rate > 20 ? 0.25 : r.rate > 0 ? 0.12 : 0.03;
                      return <td key={d} style={{ padding: 8, textAlign: 'center', background: `rgba(45,90,61,${bg})`, fontWeight: 600, color: r.rate > 0 ? S.green : S.gray }}>
                        {r.rate}%<span style={{ fontSize: 9, color: S.gray, marginLeft: 2 }}>({r.active})</span>
                      </td>;
                    })}
                  </tr>
                ))}</tbody>
              </table>
              </div>
            </Section>
          )}

          {/* User table */}
          <Section title={`用户列表 (${data.users?.total || 0})`}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr style={{ borderBottom: `2px solid ${S.border}`, background: '#faf9f7' }}>
                  {['昵称', '邮箱', '角色', '标签', '注册天数', '浏览', '收藏', '笔记', 'AI生成', '最后活跃', '状态'].map(h => (
                    <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 10, color: S.gray }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>{(data.users?.items || []).map((u: any) => (
                  <tr key={u.id} style={{ borderBottom: `1px solid ${S.border}` }}>
                    <td style={{ padding: '10px 12px', fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ width: 24, height: 24, background: S.accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{(u.display_name || 'U')[0].toUpperCase()}</div>
                        {u.display_name}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', color: S.gray, fontSize: 11 }}>{u.email}</td>
                    <td style={{ padding: '10px 12px' }}>{u.role ? <span style={{ background: S.accent, color: '#fff', padding: '1px 6px', fontSize: 9, fontWeight: 600 }}>{u.role}</span> : <span style={{ color: '#ccc' }}>-</span>}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>{(u.interest_tags || []).slice(0, 2).map((t: string) => <span key={t} style={{ fontSize: 9, color: S.coral, border: `1px solid ${S.coral}22`, padding: '0 4px' }}>{t}</span>)}{(u.interest_tags || []).length > 2 && <span style={{ fontSize: 9, color: S.gray }}>+{u.interest_tags.length - 2}</span>}</div>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: 11, color: S.gray }}>{u.days_since_register}天</td>
                    <td style={{ padding: '10px 12px', fontWeight: 600, fontFamily: S.serif }}>{u.action_count}</td>
                    <td style={{ padding: '10px 12px', fontFamily: S.serif }}>{u.bookmark_count}</td>
                    <td style={{ padding: '10px 12px', fontFamily: S.serif }}>{u.notebook_count}</td>
                    <td style={{ padding: '10px 12px', fontFamily: S.serif }}>{u.generated_count}</td>
                    <td style={{ padding: '10px 12px', fontSize: 10, color: S.gray }}>{u.last_active ? new Date(u.last_active).toLocaleDateString('zh-CN') : '-'}</td>
                    <td style={{ padding: '10px 12px' }}>{u.is_active_today ? <span style={{ color: S.green, fontWeight: 700, fontSize: 10 }}>在线</span> : <span style={{ color: '#ccc', fontSize: 10 }}>离线</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Section>
        </>) :

        /* ═══ BEHAVIORS ═══ */
        tab === 'behaviors' ? (<>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <Section title="30 天行为趋势（操作数 / 活跃用户）">
              <Bar data={data.behaviorTrends?.days} color={S.navy} labelKey="date" valueKey="actions" height={100} />
            </Section>
            <Section title="使用时段热力图（按小时）">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, 1fr)', gap: 2 }}>
                {(data.behaviorHourly?.hours || []).map((h: any) => {
                  const max = Math.max(1, ...(data.behaviorHourly?.hours || []).map((x: any) => x.count));
                  const intensity = h.count / max;
                  return (
                    <div key={h.hour} style={{ textAlign: 'center' }} title={`${h.hour}:00 — ${h.count} 次`}>
                      <div style={{ height: 32, background: `rgba(199,92,58,${Math.max(0.05, intensity)})`, marginBottom: 2 }} />
                      <span style={{ fontSize: 8, color: S.gray }}>{h.hour}</span>
                    </div>
                  );
                })}
              </div>
            </Section>
          </div>

          <Section title="热门文章 Top 20（最近 7 天）">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: `2px solid ${S.border}` }}>
                <th style={{ padding: 8, textAlign: 'left', color: S.gray, fontSize: 10 }}>#</th>
                <th style={{ padding: 8, textAlign: 'left', color: S.gray, fontSize: 10 }}>文章标题</th>
                <th style={{ padding: 8, textAlign: 'right', color: S.gray, fontSize: 10 }}>浏览次数</th>
                <th style={{ padding: 8, textAlign: 'right', color: S.gray, fontSize: 10 }}>独立用户</th>
              </tr></thead>
              <tbody>{(data.topArticles?.articles || []).map((a: any, i: number) => (
                <tr key={a.article_id} style={{ borderBottom: `1px solid ${S.border}` }}>
                  <td style={{ padding: 8, fontFamily: S.serif, fontWeight: 700, color: i < 3 ? S.coral : S.gray }}>{i + 1}</td>
                  <td style={{ padding: 8, fontSize: 12, maxWidth: 400 }}>{a.title || a.article_id.slice(0, 8)}</td>
                  <td style={{ padding: 8, textAlign: 'right', fontWeight: 700 }}>{a.views}</td>
                  <td style={{ padding: 8, textAlign: 'right' }}>{a.unique_viewers}</td>
                </tr>
              ))}</tbody>
            </table>
          </Section>

          <Section title={`操作日志（最近 200 条，共 ${data.behaviors?.total || 0} 条）`}>
            <div style={{ maxHeight: 400, overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                <thead><tr style={{ borderBottom: `2px solid ${S.border}`, position: 'sticky', top: 0, background: '#fff' }}>
                  {['时间', '用户', '操作', '文章'].map(h => (
                    <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, fontSize: 10, color: S.gray }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>{(data.behaviors?.items || []).map((b: any) => (
                  <tr key={b.id} style={{ borderBottom: `1px solid ${S.border}` }}>
                    <td style={{ padding: '6px 10px', fontSize: 10, color: S.gray }}>{b.created_at ? new Date(b.created_at).toLocaleString('zh-CN') : '-'}</td>
                    <td style={{ padding: '6px 10px', fontWeight: 600 }}>{b.user_name}</td>
                    <td style={{ padding: '6px 10px' }}><span style={{ background: S.accent, color: '#fff', padding: '1px 6px', fontSize: 9 }}>{b.action}</span></td>
                    <td style={{ padding: '6px 10px', fontSize: 11, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.article_title || b.article_id?.slice(0, 12)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Section>
        </>) :

        /* ═══ TRAFFIC ═══ */
        tab === 'traffic' ? (<>
          <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 16px' }}>访问流量（过去 72 小时）</h2>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="总请求数" value={data.traffic?.total_requests || 0} />
            <Stat label="独立访客 (IP)" value={data.traffic?.unique_ips || 0} />
            <Stat label="页面浏览" value={data.traffic?.page_views || 0} />
            <Stat label="API 调用" value={data.traffic?.api_calls || 0} />
          </div>
          <Section title="每小时请求量 / 访客数">
            <Bar data={data.traffic?.by_hour} color={S.navy} labelKey="time" valueKey="requests" height={100} />
          </Section>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Section title="热门页面">
              {(data.traffic?.top_pages || []).map((p: any, i: number) => (
                <div key={p.path} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: `1px solid ${S.border}`, fontSize: 12 }}>
                  <span><span style={{ fontFamily: S.serif, fontWeight: 700, color: i < 3 ? S.coral : S.gray, marginRight: 8 }}>{i + 1}</span><span style={{ fontFamily: 'monospace' }}>{p.path}</span></span>
                  <span style={{ fontWeight: 700 }}>{p.count}</span>
                </div>
              ))}
            </Section>
            <div>
              <Section title="访客 IP 排行">
                {(data.traffic?.top_ips || []).map((ip: any) => (
                  <div key={ip.ip} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: `1px solid ${S.border}`, fontSize: 11 }}>
                    <div>
                      <span style={{ fontFamily: 'monospace', color: S.navy }}>{ip.ip}</span>
                      {(ip.city || ip.country) && <span style={{ marginLeft: 6, fontSize: 10, color: S.coral }}>{[ip.city, ip.country].filter(Boolean).join(', ')}</span>}
                      {ip.isp && <span style={{ marginLeft: 4, fontSize: 9, color: S.gray }}>({ip.isp})</span>}
                    </div>
                    <span style={{ fontWeight: 700, minWidth: 28, textAlign: 'right' }}>{ip.count}</span>
                  </div>
                ))}
              </Section>
              <Section title="状态码">
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {Object.entries(data.traffic?.status_codes || {}).sort().map(([code, count]) => (
                    <div key={code} style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 18, fontWeight: 700, fontFamily: S.serif, color: code.startsWith('2') ? S.green : code.startsWith('3') ? S.navy : S.coral }}>{String(count)}</div>
                      <div style={{ fontSize: 10, color: S.gray }}>{code}</div>
                    </div>
                  ))}
                </div>
              </Section>
            </div>
          </div>
        </>) :

        /* ═══ CONTENT ═══ */
        tab === 'content' ? (<>
          <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 16px' }}>内容数据</h2>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="文章总数" value={data.content?.total || 0} />
            <Stat label="今日新增" value={data.content?.today || 0} />
            <Stat label="数据源" value={`${data.content?.sources?.active || 0} / ${data.content?.sources?.total || 0}`} sub="活跃 / 总数" />
          </div>
          <Section title="分类分布">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {Object.entries(data.content?.categories || {}).sort((a: any, b: any) => b[1] - a[1]).map(([cat, count]) => (
                <div key={cat} style={{ padding: '10px 12px', background: '#faf9f7', border: `1px solid ${S.border}` }}>
                  <div style={{ fontSize: 10, color: S.gray, marginBottom: 4 }}>{cat}</div>
                  <div style={{ fontFamily: S.serif, fontSize: 18, fontWeight: 700 }}>{String(count)}</div>
                </div>
              ))}
            </div>
          </Section>
        </>) :

        /* ═══ AI GENERATED ═══ */
        tab === 'generated' ? (<>
          <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 16px' }}>AI 生成内容</h2>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="总生成次数" value={data.generated?.total || 0} />
            {(data.generated?.by_type || []).map((t: any) => (
              <Stat key={t.type} label={t.type} value={t.count} />
            ))}
          </div>

          <Section title={`生成记录（${data.generated?.total || 0} 条）`}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: `2px solid ${S.border}`, background: '#faf9f7' }}>
                {['时间', '用户', '类型', '来源文章', '预览', '操作'].map(h => (
                  <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 10, color: S.gray }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>{(data.generated?.items || []).map((g: any) => (<>
                <tr key={g.id} style={{ borderBottom: `1px solid ${S.border}` }}>
                  <td style={{ padding: '10px 12px', fontSize: 10, color: S.gray, whiteSpace: 'nowrap' }}>{g.created_at ? new Date(g.created_at).toLocaleString('zh-CN') : '-'}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>{g.user_name}</td>
                  <td style={{ padding: '10px 12px' }}><span style={{ background: g.output_type === 'blog' ? S.coral : g.output_type === 'mindmap' ? S.green : S.accent, color: '#fff', padding: '2px 8px', fontSize: 9, fontWeight: 600 }}>{g.output_type_label}</span></td>
                  <td style={{ padding: '10px 12px', fontSize: 11, maxWidth: 250, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.source_title || g.source_id?.slice(0, 8)}</td>
                  <td style={{ padding: '10px 12px', fontSize: 11, color: S.gray, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.preview}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <button onClick={() => setExpandedGen(expandedGen === g.id ? null : g.id)}
                      style={{ padding: '3px 10px', border: `1px solid ${S.border}`, background: expandedGen === g.id ? S.accent : '#fff', color: expandedGen === g.id ? '#fff' : S.navy, fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
                      {expandedGen === g.id ? '收起' : '查看'}
                    </button>
                  </td>
                </tr>
                {expandedGen === g.id && (
                  <tr key={`${g.id}-detail`}><td colSpan={6} style={{ padding: 0 }}>
                    <div style={{ padding: '16px 20px', background: '#faf9f7', borderBottom: `2px solid ${S.border}` }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, marginBottom: 8 }}>生成内容详情</div>
                      {g.output_type === 'blog' && g.output_data?.content && (
                        <div style={{ fontSize: 13, lineHeight: 1.8, maxHeight: 300, overflow: 'auto' }} dangerouslySetInnerHTML={{ __html: g.output_data.content }} />
                      )}
                      {g.output_type === 'mindmap' && g.output_data?.mindmap && (
                        <div style={{ fontSize: 12 }}>
                          <div style={{ fontWeight: 700, marginBottom: 8 }}>{g.output_data.title}</div>
                          <pre style={{ fontSize: 11, background: '#fff', padding: 12, border: `1px solid ${S.border}`, maxHeight: 300, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
                            {JSON.stringify(g.output_data.mindmap, null, 2)}
                          </pre>
                        </div>
                      )}
                      {g.output_type === 'knowledge_graph' && g.output_data?.graph && (
                        <div style={{ fontSize: 12 }}>
                          <div style={{ marginBottom: 8 }}>
                            <span style={{ fontWeight: 700 }}>节点: </span>{(g.output_data.graph.nodes || []).length} 个
                            <span style={{ fontWeight: 700, marginLeft: 16 }}>关系: </span>{(g.output_data.graph.edges || []).length} 条
                          </div>
                          <div style={{ display: 'flex', gap: 16 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: S.gray, marginBottom: 6 }}>节点</div>
                              {(g.output_data.graph.nodes || []).map((n: any, i: number) => (
                                <div key={i} style={{ fontSize: 11, padding: '2px 0' }}>
                                  <span style={{ color: S.coral, fontWeight: 600 }}>{n.label || n.id}</span>
                                  {n.type && <span style={{ color: S.gray, marginLeft: 4 }}>({n.type})</span>}
                                </div>
                              ))}
                            </div>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: S.gray, marginBottom: 6 }}>关系</div>
                              {(g.output_data.graph.edges || []).map((e: any, i: number) => (
                                <div key={i} style={{ fontSize: 11, padding: '2px 0' }}>
                                  {e.source} <span style={{ color: S.coral }}>→ {e.relation} →</span> {e.target}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                      {!['blog', 'mindmap', 'knowledge_graph'].includes(g.output_type) && (
                        <pre style={{ fontSize: 11, background: '#fff', padding: 12, border: `1px solid ${S.border}`, maxHeight: 300, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
                          {JSON.stringify(g.output_data, null, 2)}
                        </pre>
                      )}
                    </div>
                  </td></tr>
                )}
              </>))}</tbody>
            </table>
          </Section>
        </>) :

        /* ═══ INVITES ═══ */
        tab === 'invites' ? (<>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: 0 }}>邀请码管理</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <select value={genCount} onChange={e => setGenCount(Number(e.target.value))} style={{ padding: '6px 10px', border: `1px solid ${S.border}`, fontSize: 12, background: '#fff' }}>
                {[1, 3, 5, 10, 20].map(n => <option key={n} value={n}>{n} 个</option>)}
              </select>
              <button disabled={generating} onClick={async () => {
                setGenerating(true);
                try {
                  const res = await fetch(`${API}/auth/generate-invites?count=${genCount}`, { method: 'POST' });
                  const d = await res.json();
                  setNewCodes(d.codes || []);
                  load();
                } catch {} finally { setGenerating(false); }
              }} style={{ padding: '8px 20px', background: S.accent, color: '#fff', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: generating ? 0.6 : 1 }}>
                {generating ? '生成中...' : '生成邀请码'}
              </button>
            </div>
          </div>
          {newCodes.length > 0 && (
            <div style={{ background: '#f0fdf4', border: `1px solid ${S.green}33`, padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: S.green }}>新生成 {newCodes.length} 个</span>
                <button onClick={() => copyText(newCodes.join('\n'), setCopiedCode, 'ALL')} style={{ padding: '4px 12px', background: copiedCode === 'ALL' ? S.green : S.accent, color: '#fff', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{copiedCode === 'ALL' ? '已复制' : '一键复制'}</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {newCodes.map(c => <button key={c} onClick={() => copyText(c, setCopiedCode, c)} style={{ padding: '6px 14px', fontFamily: 'monospace', fontSize: 14, fontWeight: 700, letterSpacing: '0.1em', background: copiedCode === c ? S.green : '#fff', color: copiedCode === c ? '#fff' : S.navy, border: `1px solid ${copiedCode === c ? S.green : S.border}`, cursor: 'pointer' }}>{copiedCode === c ? '已复制' : c}</button>)}
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="总数" value={ov?.invites?.total || 0} />
            <Stat label="已使用" value={ov?.invites?.used || 0} />
            <Stat label="可用" value={ov?.invites?.available || 0} color={S.green} />
            <Stat label="转化率" value={pct(ov?.invites?.conversion || 0)} color={S.coral} />
          </div>
          <Section title="邀请码列表">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: `2px solid ${S.border}`, background: '#faf9f7' }}>
                {['邀请码', '状态', '创建者', '使用者', '使用时间', '过期时间'].map(h => (
                  <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 10, color: S.gray }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>{(data.invites?.items || []).map((inv: any) => (
                <tr key={inv.code} style={{ borderBottom: `1px solid ${S.border}` }}>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 700, fontSize: 14, letterSpacing: '0.1em', color: inv.used_by ? '#ccc' : S.navy }}>{inv.code}</td>
                  <td style={{ padding: '10px 12px' }}>{inv.used_by ? <span style={{ background: S.gray, color: '#fff', padding: '1px 6px', fontSize: 9 }}>已使用</span> : <span style={{ background: S.green, color: '#fff', padding: '1px 6px', fontSize: 9 }}>可用</span>}</td>
                  <td style={{ padding: '10px 12px', fontSize: 11 }}>{inv.creator_name}</td>
                  <td style={{ padding: '10px 12px', fontSize: 11 }}>{inv.user_name || '-'}</td>
                  <td style={{ padding: '10px 12px', fontSize: 10, color: S.gray }}>{inv.used_at ? new Date(inv.used_at).toLocaleString('zh-CN') : '-'}</td>
                  <td style={{ padding: '10px 12px', fontSize: 10, color: S.gray }}>{inv.expires_at ? new Date(inv.expires_at).toLocaleDateString('zh-CN') : '-'}</td>
                </tr>
              ))}</tbody>
            </table>
          </Section>
        </>) :

        /* ═══ SYSTEM ═══ */
        tab === 'system' ? (<>
          <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 16px' }}>系统监控</h2>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <Stat label="数据库大小" value={`${data.system?.database?.size_mb || 0} MB`} />
            <Stat label="磁盘使用" value={`${data.system?.disk?.used_gb || 0} / ${data.system?.disk?.total_gb || 0} GB`} sub={`${data.system?.disk?.usage_pct || 0}% 已用`} color={data.system?.disk?.usage_pct > 80 ? S.coral : S.navy} />
            <Stat label="剩余空间" value={`${data.system?.disk?.free_gb || 0} GB`} />
          </div>
          <Section title="数据表行数">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {Object.entries(data.system?.database?.tables || {}).map(([name, count]) => (
                <div key={name} style={{ padding: '10px 14px', background: '#faf9f7', border: `1px solid ${S.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontFamily: 'monospace' }}>{name}</span>
                  <span style={{ fontFamily: S.serif, fontSize: 16, fontWeight: 700 }}>{fmt(Number(count))}</span>
                </div>
              ))}
            </div>
          </Section>
        </>) : null}
      </main>
    </div>
  );
}
