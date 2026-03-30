'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

interface Article {
  id: string; title: string; url: string; source_id: string;
  category: string; tags: string[]; importance_score: number;
  published_at: string | null;
}

interface DigestGroup {
  category: string; label: string; icon: string;
  total: number; top_importance: number; preview: Article[];
}

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 3600) return Math.floor(diff / 60) + 'm';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h';
  return Math.floor(diff / 86400) + 'd';
}

export default function BriefingPage() {
  const [groups, setGroups] = useState<DigestGroup[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getDigest().then(data => setGroups(data.groups || [])).catch(() => {});
  }, []);

  const expand = async (cat: string) => {
    if (expanded === cat) { setExpanded(null); return; }
    setExpanded(cat);
    setLoading(true);
    try {
      const data = await api.getFeed({ limit: '30', category: cat });
      setArticles(data.items || []);
    } catch {}
    setLoading(false);
  };

  const total = groups.reduce((s, g) => s + g.total, 0);

  return (
    <div className="h-screen bg-[#f2f2f7] dark:bg-[#0c0c14] flex flex-col">
      <header className="px-8 pt-8 pb-4 flex items-center gap-4">
        <Link href="/" className="text-[#007aff] text-[13px] hover:underline">← 返回</Link>
        <div>
          <h1 className="text-[22px] font-bold text-[#1c1c1e] dark:text-white">每日简报</h1>
          <p className="text-[13px] text-[#8e8e93] dark:text-[#888]">共 {total} 篇文章 · {groups.length} 个分类</p>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="max-w-[720px] space-y-3">
          {groups.map(g => (
            <div key={g.category} className="bg-white dark:bg-[#12121c] rounded-2xl border border-[#e5e5ea] dark:border-[#1e1e2e] overflow-hidden">
              <button onClick={() => expand(g.category)}
                className={`w-full flex items-center gap-3 px-5 py-4 text-left transition-colors ${
                  expanded === g.category ? 'bg-[#007aff]/5' : 'hover:bg-[#f9f9fb] dark:hover:bg-[#14141e]'
                }`}>
                <span className={`text-[10px] text-[#c7c7cc] dark:text-[#666] transition-transform ${expanded === g.category ? 'rotate-90' : ''}`}>▶</span>
                <div className="flex-1">
                  <span className="text-[15px] font-medium text-[#1c1c1e] dark:text-white">{g.label}</span>
                  <span className="text-[12px] text-[#8e8e93] dark:text-[#888] ml-2">{g.total} 篇</span>
                </div>
                <div className="w-16 h-1.5 bg-[#e5e5ea] rounded-full overflow-hidden">
                  <div className="h-full bg-[#007aff] rounded-full" style={{ width: `${Math.min(100, (g.total / Math.max(total, 1)) * 300)}%` }} />
                </div>
              </button>

              {expanded === g.category && (
                <div className="border-t border-[#f2f2f7] dark:border-[#1a1a28] px-5 py-2">
                  {loading ? (
                    <p className="text-[12px] text-[#8e8e93] dark:text-[#888] py-3 text-center">加载中...</p>
                  ) : articles.map(a => (
                    <div key={a.id} className="flex items-start gap-3 py-2.5 border-b border-[#f9f9fb] last:border-0">
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] text-[#1c1c1e] dark:text-white leading-snug line-clamp-2">{a.title}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[11px] text-[#8e8e93] dark:text-[#888]">{a.source_id}</span>
                          <span className="text-[11px] text-[#c7c7cc] dark:text-[#666]">{timeAgo(a.published_at)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 mt-1">
                        <div className="w-6 h-1 bg-[#e5e5ea] rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{
                            width: `${a.importance_score * 100}%`,
                            background: a.importance_score >= 0.7 ? '#34c759' : a.importance_score >= 0.4 ? '#ff9500' : '#ff3b30'
                          }} />
                        </div>
                        <span className="text-[9px] text-[#8e8e93] dark:text-[#888]">{a.importance_score.toFixed(1)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
