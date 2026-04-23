'use client';
import { useEffect, useRef } from 'react';

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  r: number;
  color: string;
  phase: number;
}

const PALETTE = [
  '#c75c3a', '#c49656', '#4a8976', '#6b7fa0', '#8e6bb0',
  '#b88c5e', '#5e9bb8', '#8e5e7a', '#a06b4a', '#7e8ea0',
  '#1a2332',
];

interface LoadingNebulaProps {
  width: number;
  height: number;
  particleCount?: number;
  linkDistance?: number;
}

/**
 * P1-7: 单一 useEffect · 粒子只初始化一次 · 动画闭包稳定
 * P1-8: 每次 effect 开头 setTransform reset，防 DPR scale 叠加
 * P1-9: document.hidden 暂停 RAF，不可见不吃 CPU
 * P1-10: 粒子数 90→55 · 连接距离适中 · 连线 O(N²) 但总次数 <1.5k/帧
 */
export default function LoadingNebula({
  width, height, particleCount = 55, linkDistance = 120,
}: LoadingNebulaProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number>(0);
  const dimsRef = useRef({ w: Math.max(width, 300), h: Math.max(height, 300) });

  // dims 随 props 更新（不触发 effect 重跑，只改引用值）
  dimsRef.current = { w: Math.max(width, 300), h: Math.max(height, 300) };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 初始化粒子（只在组件 mount 或 count 变化时）
    const { w: w0, h: h0 } = dimsRef.current;
    particlesRef.current = Array.from({ length: particleCount }, () => ({
      x: Math.random() * w0,
      y: Math.random() * h0,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      r: 1.5 + Math.random() * 2.5,
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      phase: Math.random() * Math.PI * 2,
    }));

    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        // P1-9: 不可见就暂停（仍保持 RAF 用于 visible 后恢复）
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const { w, h } = dimsRef.current;
      const dpr = window.devicePixelRatio || 1;

      // P1-8: 每帧先重置 transform，再按当前 DPR + 尺寸设置画布
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const ps = particlesRef.current;
      const lnkD = linkDistance;
      const lnkD2 = lnkD * lnkD;

      // 连线
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i];
        for (let j = i + 1; j < ps.length; j++) {
          const b = ps[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < lnkD2) {
            const d = Math.sqrt(d2);
            const alpha = (1 - d / lnkD) * 0.22;
            ctx.strokeStyle = `rgba(138,143,150,${alpha})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // 粒子
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) { p.vx *= -1; p.x = Math.max(0, Math.min(w, p.x)); }
        if (p.y < 0 || p.y > h) { p.vy *= -1; p.y = Math.max(0, Math.min(h, p.y)); }

        p.phase += 0.02;
        const pulse = 0.6 + Math.sin(p.phase) * 0.35;
        const alphaHex = Math.round(pulse * 255).toString(16).padStart(2, '0');

        if (Number.isFinite(p.x) && Number.isFinite(p.y) && p.r > 0) {
          try {
            const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
            glow.addColorStop(0, p.color + alphaHex);
            glow.addColorStop(1, p.color + '00');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 4, 0, 2 * Math.PI);
            ctx.fill();
          } catch {}
        }

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 2 * Math.PI);
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [particleCount, linkDistance]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        width: '100%', height: '100%',
      }}
    />
  );
}
