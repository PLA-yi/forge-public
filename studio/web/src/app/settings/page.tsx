'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import Nav from '@/components/Nav';

const TAGS = [
  'LLM', 'NLP', 'CV', '多模态', '语音AI', 'AI Agent', 'RAG',
  '具身智能', 'AI安全', 'AI芯片', 'AI Infra', '开源模型',
  'AI编程', 'AI绘画', 'AI视频', '数字人', '企业AI',
  'AI医疗', 'AI教育', 'AI金融', 'AI电商', '融资',
  '政策法规', '独立开发', 'Prompt工程', 'AI变现', 'AI工作流',
];

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user?.display_name);
      setTags(user?.interest_tags || []);
    }
  }, [user]);

  const save = async () => {
    await api.updateMe({ display_name: displayName, interest_tags: tags });
    await refreshUser();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // auth guard removed

  return (
    <div>
      <Nav />
      <main className="max-w-lg mx-auto p-6">
        <h2 className="text-lg font-semibold text-[#1a1a2e] dark:text-white mb-4">设置</h2>
        <div className="bg-white dark:bg-[#14141e] border border-[#ececf0] dark:border-[#1e1e2e] rounded-lg p-6 space-y-4">
          <div>
            <label className="text-xs text-[#8c8ca1] dark:text-[#888] mb-1 block">昵称</label>
            <input value={displayName} onChange={e => setDisplayName(e.target.value)}
              className="w-full bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#2a2a3a] rounded-lg px-3 py-2 text-sm text-[#1a1a2e] dark:text-[#e2e4ed] focus:outline-none focus:border-[#6c5ce7]" />
          </div>
          <div>
            <label className="text-xs text-[#8c8ca1] dark:text-[#888] mb-1 block">邮箱</label>
            <input value={user?.email} disabled className="w-full bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#1e1e2e] rounded-lg px-3 py-2 text-sm text-[#b0b0c0] dark:text-[#666]" />
          </div>
          <div>
            <label className="text-xs text-[#8c8ca1] dark:text-[#888] mb-2 block">兴趣标签</label>
            <div className="flex flex-wrap gap-2">
              {TAGS.map(t => (
                <button key={t} onClick={() => setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])}
                  className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                    tags.includes(t) ? 'bg-[#6c5ce7] text-white' : 'bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#1e1e2e] text-[#8c8ca1] dark:text-[#888] hover:border-[#6c5ce7] hover:text-[#6c5ce7]'
                  }`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <button onClick={save} className="w-full bg-[#6c5ce7] hover:bg-[#5a4bd1] text-white rounded-lg py-2 text-sm">
            {saved ? '已保存' : '保存'}
          </button>
        </div>
      </main>
    </div>
  );
}
