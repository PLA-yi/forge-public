'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

const links = [
  { href: '/', label: '信息流' },
  { href: '/search', label: '搜索' },
  { href: '/brief', label: '简报' },
  { href: '/bookmarks', label: '收藏' },
  { href: '/notebooks', label: '笔记本' },
  { href: '/history', label: '生成历史' },
];

export default function Nav() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <nav className="bg-white dark:bg-[#12121c] border-b border-[#ececf0] dark:border-[#1e1e2e] px-6 py-3 flex items-center justify-between sticky top-0 z-50">
      <div className="flex items-center gap-6">
        <Link href="/" className="text-lg font-semibold">
          <span className="text-[#6c5ce7]">FORGE</span>{' '}
          <span className="text-[#1a1a2e] dark:text-white">Studio</span>
        </Link>
        <div className="flex gap-1">
          {links.map(l => (
            <Link key={l.href} href={l.href}
              className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
                pathname === l.href
                  ? 'bg-[#6c5ce7] text-white'
                  : 'text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e] dark:hover:text-[#ccc] hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28]'
              }`}>
              {l.label}
            </Link>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 text-sm">
        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e] dark:hover:text-white hover:bg-[#f0f1f5] dark:hover:bg-[#1a1a28] transition-colors"
        >
          {theme === 'dark' ? (
            /* Sun icon */
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5"/>
              <line x1="12" y1="1" x2="12" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="23"/>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
              <line x1="1" y1="12" x2="3" y2="12"/>
              <line x1="21" y1="12" x2="23" y2="12"/>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
          ) : (
            /* Moon icon */
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
            </svg>
          )}
        </button>
        {user && (
          <>
            <Link href="/settings" className="text-[#8c8ca1] dark:text-[#888] hover:text-[#1a1a2e] dark:hover:text-white">{user.display_name}</Link>
            <button onClick={logout} className="text-[#8c8ca1] dark:text-[#888] hover:text-[#e17055]">退出</button>
          </>
        )}
      </div>
    </nav>
  );
}
