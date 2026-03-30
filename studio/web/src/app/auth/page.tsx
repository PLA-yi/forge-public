'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isLogin) {
        await login(email, password);
        router.push('/');
      } else {
        await register(email, password, displayName);
        router.push('/onboarding');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold text-center mb-2">
          <span className="text-[#6c5ce7]">FORGE</span>{' '}
          <span className="text-[#1a1a2e] dark:text-white">Studio</span>
        </h1>
        <p className="text-center text-[#8c8ca1] dark:text-[#888] text-sm mb-8">AI 智能阅读加工工作台</p>

        <div className="bg-white dark:bg-[#14141e] border border-[#ececf0] dark:border-[#1e1e2e] rounded-xl p-6">
          <div className="flex mb-6 bg-[#f5f6fa] dark:bg-[#0c0c14] rounded-lg p-1">
            <button onClick={() => setIsLogin(true)}
              className={`flex-1 py-2 text-sm rounded-md ${isLogin ? 'bg-[#6c5ce7] text-white' : 'text-[#8c8ca1] dark:text-[#888]'}`}>
              登录
            </button>
            <button onClick={() => setIsLogin(false)}
              className={`flex-1 py-2 text-sm rounded-md ${!isLogin ? 'bg-[#6c5ce7] text-white' : 'text-[#8c8ca1] dark:text-[#888]'}`}>
              注册
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <input type="text" placeholder="昵称" value={displayName} onChange={e => setDisplayName(e.target.value)}
                className="w-full bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#2a2a3a] rounded-lg px-4 py-2.5 text-sm text-[#1a1a2e] dark:text-[#e2e4ed] focus:border-[#6c5ce7] focus:outline-none" required />
            )}
            <input type="email" placeholder="邮箱" value={email} onChange={e => setEmail(e.target.value)}
              className="w-full bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#2a2a3a] rounded-lg px-4 py-2.5 text-sm text-[#1a1a2e] dark:text-[#e2e4ed] focus:border-[#6c5ce7] focus:outline-none" required />
            <input type="password" placeholder="密码" value={password} onChange={e => setPassword(e.target.value)}
              className="w-full bg-[#f5f6fa] dark:bg-[#0c0c14] border border-[#ececf0] dark:border-[#2a2a3a] rounded-lg px-4 py-2.5 text-sm text-[#1a1a2e] dark:text-[#e2e4ed] focus:border-[#6c5ce7] focus:outline-none" required />
            {error && <p className="text-[#e17055] text-xs">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full bg-[#6c5ce7] hover:bg-[#5a4bd1] text-white rounded-lg py-2.5 text-sm font-medium disabled:opacity-50">
              {loading ? '...' : isLogin ? '登录' : '注册'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
