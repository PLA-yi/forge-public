'use client';
import { useEffect } from 'react';
import AuthForm from './AuthForm';

const S = {
  navy: '#1a2332', gray: '#6b7280', serif: "Georgia, 'Times New Roman', serif",
};

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'reset';
  onClose: () => void;
  onAuthed: (info: { mode: 'login' | 'register' | 'reset' }) => void;
}

export default function AuthModal({ open, initialMode = 'login', onClose, onAuthed }: AuthModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(26,35,50,.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backdropFilter: 'blur(3px)',
      }}>
      <div onClick={e => e.stopPropagation()}
        style={{ position: 'relative', width: 400, maxWidth: '90vw' }}>
        <button onClick={onClose} aria-label="关闭"
          style={{
            position: 'absolute', top: -36, right: 0, background: 'transparent',
            border: 'none', color: '#fff', fontSize: 22, cursor: 'pointer',
            padding: '4px 8px', lineHeight: 1,
          }}>×</button>

        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
              <rect x="2" y="2" width="28" height="28" rx="2"/>
              <path d="M9 22V10h10M9 16h8" fill="none"/>
              <line x1="22" y1="10" x2="22" y2="22"/>
            </svg>
            <span style={{ fontFamily: S.serif, fontWeight: 800, fontSize: 18, letterSpacing: 3, color: '#fff' }}>FORGE</span>
          </div>
        </div>

        <AuthForm initialMode={initialMode} onSuccess={onAuthed} />
      </div>
    </div>
  );
}
