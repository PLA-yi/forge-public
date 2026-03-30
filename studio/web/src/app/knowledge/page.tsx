'use client';
import Link from 'next/link';

export default function KnowledgePage() {
  return (
    <div className="h-screen bg-[#f2f2f7] dark:bg-[#0c0c14] flex flex-col">
      <header className="px-8 pt-8 pb-4 flex items-center gap-4">
        <Link href="/" className="text-[#007aff] text-[13px] hover:underline">← 返回</Link>
        <div>
          <h1 className="text-[22px] font-bold text-[#1c1c1e] dark:text-white">知识库</h1>
          <p className="text-[13px] text-[#8e8e93] dark:text-[#888]">收藏、整理、检索你的信息资产</p>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#5856d6]/10 flex items-center justify-center text-[28px] text-[#5856d6] mx-auto mb-4">◈</div>
          <p className="text-[15px] text-[#8e8e93] dark:text-[#888]">知识库功能开发中</p>
          <p className="text-[12px] text-[#c7c7cc] dark:text-[#666] mt-1">将支持文章收藏、笔记整理、向量检索</p>
        </div>
      </main>
    </div>
  );
}
