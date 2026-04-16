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

function fmt(n: number) { return n.toLocaleString(); }

function StatCard({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px', flex: 1 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 8 }}>{label}</div>
      <div style={{ fontFamily: S.serif, fontSize: 32, fontWeight: 700, color: S.navy }}>{typeof value === 'number' ? fmt(value) : value}</div>
      {sub && <div style={{ fontSize: 12, color: S.gray, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function MiniBar({ data, maxVal, color }: { data: { date: string; count: number }[]; maxVal: number; color: string }) {
  if (!data.length) return <div style={{ color: S.gray, fontSize: 12, fontStyle: 'italic' }}>暂无数据</div>;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 80 }}>
      {data.map((d, i) => (
        <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <div style={{
            width: '100%', minHeight: 2,
            height: maxVal > 0 ? Math.max(2, (d.count / maxVal) * 70) : 2,
            background: color, borderRadius: '2px 2px 0 0',
            transition: 'height 0.3s',
          }} />
          {i % 5 === 0 && (
            <span style={{ fontSize: 8, color: S.gray, whiteSpace: 'nowrap' }}>{d.date.slice(5)}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any>(null);
  const [regTrend, setRegTrend] = useState<any[]>([]);
  const [activeTrend, setActiveTrend] = useState<any[]>([]);
  const [actionTrend, setActionTrend] = useState<any[]>([]);
  const [invites, setInvites] = useState<any>(null);
  const [traffic, setTraffic] = useState<any>(null);
  const [tab, setTab] = useState<'overview' | 'users' | 'invites' | 'traffic'>('overview');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genCount, setGenCount] = useState(5);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  const copyText = (text: string, key: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedCode(key);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch {}
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [ov, us, reg, act, acn, inv, trf] = await Promise.all([
          fetch(`${API}/admin/overview`).then(r => r.json()),
          fetch(`${API}/admin/users?limit=100`).then(r => r.json()),
          fetch(`${API}/admin/trends/registrations?days=30`).then(r => r.json()),
          fetch(`${API}/admin/trends/active-users?days=30`).then(r => r.json()),
          fetch(`${API}/admin/trends/actions?days=30`).then(r => r.json()),
          fetch(`${API}/admin/invites?limit=100`).then(r => r.json()),
          fetch(`${API}/admin/traffic?hours=24`).then(r => r.json()),
        ]);
        setOverview(ov);
        setUsers(us);
        setRegTrend(reg.days || []);
        setActiveTrend(act.days || []);
        setActionTrend(acn.days || []);
        setInvites(inv);
        setTraffic(trf);
      } catch (e) {
        console.error('Admin load failed:', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const regMax = Math.max(1, ...regTrend.map(d => d.count));
  const activeMax = Math.max(1, ...activeTrend.map(d => d.count));
  const actionMax = Math.max(1, ...actionTrend.map(d => d.total || 0));

  return (
    <div style={{ background: S.bg, minHeight: '100vh', fontFamily: S.sans, color: S.navy }}>
      {/* Header */}
      <header style={{ background: S.accent, color: '#fff', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
            <rect x="2" y="2" width="28" height="28" rx="2"/>
            <path d="M9 22V10h10M9 16h8" fill="none"/>
            <line x1="22" y1="10" x2="22" y2="22"/>
          </svg>
          <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 17, letterSpacing: 3 }}>FORGE</span>
          <span style={{ fontSize: 12, opacity: 0.6, marginLeft: 8, letterSpacing: '0.1em' }}>ADMIN</span>
        </div>
        <button onClick={() => router.push('/')} style={{ padding: '6px 16px', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
          返回前台
        </button>
      </header>

      {/* Tab Nav */}
      <div style={{ borderBottom: `1px solid ${S.border}`, background: S.bg, padding: '0 32px' }}>
        <div style={{ display: 'flex', gap: 0 }}>
          {([
            { key: 'overview', label: '数据概览' },
            { key: 'traffic', label: '访问流量' },
            { key: 'users', label: '用户管理' },
            { key: 'invites', label: '邀请码' },
          ] as const).map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} style={{
              padding: '14px 24px', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 14, fontWeight: tab === t.key ? 700 : 400, color: tab === t.key ? S.navy : S.gray,
              borderBottom: tab === t.key ? `2px solid ${S.navy}` : '2px solid transparent',
              fontFamily: S.sans,
            }}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 60, color: S.gray }}>加载中...</div>
        ) : tab === 'overview' ? (
          <>
            {/* Key Metrics */}
            <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 20px' }}>核心指标</h2>
            <div style={{ display: 'flex', gap: 16, marginBottom: 32 }}>
              <StatCard label="注册用户总数" value={overview?.users?.total || 0} />
              <StatCard label="今日新注册" value={overview?.users?.today || 0} sub={`本周 ${overview?.users?.this_week || 0} · 本月 ${overview?.users?.this_month || 0}`} />
              <StatCard label="今日活跃用户" value={overview?.active_users?.today || 0} sub={`本周 ${overview?.active_users?.this_week || 0} · 本月 ${overview?.active_users?.this_month || 0}`} />
              <StatCard label="今日操作数" value={overview?.actions_today || 0} />
            </div>

            <div style={{ display: 'flex', gap: 16, marginBottom: 40 }}>
              <StatCard label="邀请码总数" value={overview?.invites?.total || 0} sub={`已用 ${overview?.invites?.used || 0} · 可用 ${overview?.invites?.available || 0}`} />
              <StatCard label="收藏总数" value={overview?.bookmarks_total || 0} />
              <div style={{ flex: 1 }} />
              <div style={{ flex: 1 }} />
            </div>

            {/* Trends */}
            <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 20px' }}>30 天趋势</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 32 }}>
              {/* Registration trend */}
              <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>每日注册</div>
                <MiniBar data={regTrend} maxVal={regMax} color={S.navy} />
                <div style={{ fontSize: 11, color: S.gray, marginTop: 8, textAlign: 'right' }}>
                  总计 {regTrend.reduce((s, d) => s + d.count, 0)} 人
                </div>
              </div>

              {/* Active users trend */}
              <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>每日活跃用户</div>
                <MiniBar data={activeTrend} maxVal={activeMax} color={S.green} />
                <div style={{ fontSize: 11, color: S.gray, marginTop: 8, textAlign: 'right' }}>
                  峰值 {Math.max(0, ...activeTrend.map(d => d.count))} 人
                </div>
              </div>

              {/* Actions trend */}
              <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>每日操作数</div>
                <MiniBar data={actionTrend.map(d => ({ date: d.date, count: d.total || 0 }))} maxVal={actionMax} color={S.coral} />
                <div style={{ fontSize: 11, color: S.gray, marginTop: 8, textAlign: 'right' }}>
                  总计 {actionTrend.reduce((s, d) => s + (d.total || 0), 0)} 次
                </div>
              </div>
            </div>
          </>
        ) : tab === 'traffic' ? (
          <>
            <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: '0 0 20px' }}>访问流量（过去 24 小时）</h2>
            <div style={{ display: 'flex', gap: 16, marginBottom: 32 }}>
              <StatCard label="总请求数" value={traffic?.total_requests || 0} />
              <StatCard label="独立访客 (IP)" value={traffic?.unique_ips || 0} />
              <StatCard label="页面浏览" value={traffic?.page_views || 0} />
              <StatCard label="API 调用" value={traffic?.api_calls || 0} />
            </div>

            {/* Hourly chart */}
            <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px', marginBottom: 24 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>每小时请求量 / 访客数</div>
              {(traffic?.by_hour || []).length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 100 }}>
                  {(traffic?.by_hour || []).map((h: any, i: number) => {
                    const maxReq = Math.max(1, ...((traffic?.by_hour || []) as any[]).map((x: any) => x.requests));
                    return (
                      <div key={h.time} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }} title={`${h.time}\n请求: ${h.requests}\n访客: ${h.visitors}`}>
                        <div style={{ fontSize: 8, color: S.coral, fontWeight: 700 }}>{h.visitors > 0 ? h.visitors : ''}</div>
                        <div style={{ width: '100%', height: Math.max(2, (h.requests / maxReq) * 80), background: S.navy, borderRadius: '2px 2px 0 0' }} />
                        {i % 3 === 0 && <span style={{ fontSize: 8, color: S.gray }}>{h.time.slice(11, 16)}</span>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ color: S.gray, fontSize: 12, fontStyle: 'italic' }}>暂无数据（nginx 重启后开始记录）</div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
              {/* Top pages */}
              <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>热门页面</div>
                {(traffic?.top_pages || []).map((p: any, i: number) => (
                  <div key={p.path} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: `1px solid ${S.border}` }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: S.serif, fontSize: 14, fontWeight: 700, color: i < 3 ? S.coral : S.gray, minWidth: 20 }}>{i + 1}</span>
                      <span style={{ fontSize: 12, color: S.navy, fontFamily: 'monospace' }}>{p.path.length > 40 ? p.path.slice(0, 40) + '...' : p.path}</span>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: S.navy }}>{p.count}</span>
                  </div>
                ))}
                {(traffic?.top_pages || []).length === 0 && <div style={{ color: S.gray, fontSize: 12 }}>暂无数据</div>}
              </div>

              {/* Top IPs + Status codes */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>访客 IP 排行</div>
                  {(traffic?.top_ips || []).map((ip: any, i: number) => (
                    <div key={ip.ip} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: `1px solid ${S.border}`, fontSize: 12 }}>
                      <div>
                        <span style={{ fontFamily: 'monospace', color: S.navy }}>{ip.ip}</span>
                        {(ip.city || ip.country) && (
                          <span style={{ marginLeft: 8, fontSize: 10, color: S.coral, fontWeight: 600 }}>
                            {[ip.city, ip.region, ip.country].filter(Boolean).join(', ')}
                          </span>
                        )}
                        {ip.isp && (
                          <span style={{ marginLeft: 6, fontSize: 9, color: S.gray }}>({ip.isp})</span>
                        )}
                      </div>
                      <span style={{ fontWeight: 700, minWidth: 30, textAlign: 'right' }}>{ip.count}</span>
                    </div>
                  ))}
                  {(traffic?.top_ips || []).length === 0 && <div style={{ color: S.gray, fontSize: 12 }}>暂无数据</div>}
                </div>

                <div style={{ background: S.card, border: `1px solid ${S.border}`, padding: '20px 24px' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: S.gray, letterSpacing: '0.08em', marginBottom: 14 }}>状态码分布</div>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {Object.entries(traffic?.status_codes || {}).sort().map(([code, count]) => (
                      <div key={code} style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 20, fontWeight: 700, fontFamily: S.serif, color: code.startsWith('2') ? S.green : code.startsWith('3') ? S.navy : S.coral }}>{String(count)}</div>
                        <div style={{ fontSize: 10, color: S.gray, fontWeight: 600 }}>{code}</div>
                      </div>
                    ))}
                  </div>
                  {Object.keys(traffic?.status_codes || {}).length === 0 && <div style={{ color: S.gray, fontSize: 12 }}>暂无数据</div>}
                </div>
              </div>
            </div>
          </>
        ) : tab === 'users' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: 0 }}>用户列表</h2>
              <span style={{ fontSize: 12, color: S.gray }}>共 {users?.total || 0} 个用户</span>
            </div>
            <div style={{ background: S.card, border: `1px solid ${S.border}`, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontFamily: S.sans }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${S.border}`, background: '#faf9f7' }}>
                    {['昵称', '邮箱', '角色', '兴趣标签', '注册时间', '操作数', '最后活跃', '邀请码'].map(h => (
                      <th key={h} style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: S.gray, letterSpacing: '0.05em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(users?.items || []).map((u: any, i: number) => (
                    <tr key={u.id} style={{ borderBottom: `1px solid ${S.border}` }}>
                      <td style={{ padding: '12px 14px', fontWeight: 600 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 28, height: 28, background: S.accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>
                            {(u.display_name || 'U')[0].toUpperCase()}
                          </div>
                          {u.display_name}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', color: S.gray }}>{u.email}</td>
                      <td style={{ padding: '12px 14px' }}>
                        {u.role ? (
                          <span style={{ background: S.accent, color: '#fff', padding: '2px 8px', fontSize: 10, fontWeight: 600 }}>{u.role}</span>
                        ) : (
                          <span style={{ color: '#ccc', fontSize: 11 }}>未设置</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {(u.interest_tags || []).slice(0, 3).map((t: string) => (
                            <span key={t} style={{ fontSize: 10, color: S.coral, border: `1px solid ${S.coral}33`, padding: '1px 6px' }}>{t}</span>
                          ))}
                          {(u.interest_tags || []).length > 3 && (
                            <span style={{ fontSize: 10, color: S.gray }}>+{u.interest_tags.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('zh-CN') : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, fontFamily: S.serif }}>
                        {u.action_count}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {u.last_active ? new Date(u.last_active).toLocaleDateString('zh-CN') : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {u.invite_codes_generated}
                      </td>
                    </tr>
                  ))}
                  {(!users?.items || users.items.length === 0) && (
                    <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: S.gray }}>暂无用户</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ fontFamily: S.serif, fontSize: 20, fontWeight: 700, margin: 0 }}>邀请码管理</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: S.gray }}>共 {invites?.total || 0} 个</span>
                <select value={genCount} onChange={e => setGenCount(Number(e.target.value))}
                  style={{ padding: '6px 10px', border: `1px solid ${S.border}`, fontSize: 12, background: '#fff', color: S.navy }}>
                  {[1, 3, 5, 10, 20].map(n => (
                    <option key={n} value={n}>{n} 个</option>
                  ))}
                </select>
                <button
                  disabled={generating}
                  onClick={async () => {
                    setGenerating(true);
                    try {
                      const res = await fetch(`${API}/auth/generate-invites?count=${genCount}`, { method: 'POST' });
                      const data = await res.json();
                      // Reload invites and overview
                      const [inv, ov] = await Promise.all([
                        fetch(`${API}/admin/invites?limit=100`).then(r => r.json()),
                        fetch(`${API}/admin/overview`).then(r => r.json()),
                      ]);
                      setInvites(inv);
                      setOverview(ov);
                      setNewCodes(data.codes || []);
                    } catch (e) {
                      setNewCodes([]);
                    } finally {
                      setGenerating(false);
                    }
                  }}
                  style={{
                    padding: '8px 20px', background: S.accent, color: '#fff', border: 'none',
                    fontSize: 13, fontWeight: 700, cursor: generating ? 'not-allowed' : 'pointer',
                    opacity: generating ? 0.6 : 1,
                  }}>
                  {generating ? '生成中...' : '生成邀请码'}
                </button>
              </div>
            </div>
            {/* Newly generated codes */}
            {newCodes.length > 0 && (
              <div style={{ background: '#f0fdf4', border: `1px solid #2d5a3d33`, padding: '20px 24px', marginBottom: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: S.green }}>新生成 {newCodes.length} 个邀请码</span>
                  <button onClick={() => copyText(newCodes.join('\n'), 'ALL')}
                    style={{ padding: '6px 16px', background: copiedCode === 'ALL' ? S.green : S.accent, color: '#fff', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                    {copiedCode === 'ALL' ? '已全部复制' : '一键复制全部'}
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {newCodes.map(code => (
                    <button key={code} onClick={() => copyText(code, code)}
                      style={{
                        padding: '8px 16px', fontFamily: 'monospace', fontSize: 15, fontWeight: 700, letterSpacing: '0.12em',
                        background: copiedCode === code ? S.green : '#fff', color: copiedCode === code ? '#fff' : S.navy,
                        border: `1px solid ${copiedCode === code ? S.green : S.border}`, cursor: 'pointer',
                      }}>
                      {copiedCode === code ? '已复制' : code}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
              <StatCard label="总数" value={overview?.invites?.total || 0} />
              <StatCard label="已使用" value={overview?.invites?.used || 0} />
              <StatCard label="可用" value={overview?.invites?.available || 0} />
            </div>
            <div style={{ background: S.card, border: `1px solid ${S.border}`, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontFamily: S.sans }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${S.border}`, background: '#faf9f7' }}>
                    {['邀请码', '状态', '创建者', '使用者', '使用时间', '过期时间', '创建时间'].map(h => (
                      <th key={h} style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: S.gray, letterSpacing: '0.05em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(invites?.items || []).map((inv: any) => (
                    <tr key={inv.code} style={{ borderBottom: `1px solid ${S.border}` }}>
                      <td style={{ padding: '12px 14px', fontFamily: 'monospace', fontWeight: 700, fontSize: 15, letterSpacing: '0.12em', color: inv.used_by ? '#ccc' : S.navy }}>
                        {inv.code}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        {inv.used_by ? (
                          <span style={{ background: S.gray, color: '#fff', padding: '2px 8px', fontSize: 10, fontWeight: 600 }}>已使用</span>
                        ) : (
                          <span style={{ background: S.green, color: '#fff', padding: '2px 8px', fontSize: 10, fontWeight: 600 }}>可用</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 12 }}>{inv.creator_name}</td>
                      <td style={{ padding: '12px 14px', fontSize: 12 }}>{inv.user_name || '-'}</td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {inv.used_at ? new Date(inv.used_at).toLocaleString('zh-CN') : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {inv.expires_at ? new Date(inv.expires_at).toLocaleDateString('zh-CN') : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 11, color: S.gray }}>
                        {inv.created_at ? new Date(inv.created_at).toLocaleDateString('zh-CN') : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
