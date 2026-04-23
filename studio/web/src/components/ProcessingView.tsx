'use client';
import { useState } from 'react';
import PipelineView from './PipelineView';
import GraphView from './GraphView';

type SubTab = 'pipeline' | 'graph';

export default function ProcessingView() {
  const [sub, setSub] = useState<SubTab>('pipeline');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 700 }}>
      {/* Sub-tab 切换条 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '4px', marginBottom: 18,
        background: 'var(--bg-card)', border: '1px solid var(--line)',
        width: 'fit-content',
      }}>
        {([
          { key: 'pipeline' as const, label: '管线' },
          { key: 'graph' as const, label: '关系图' },
        ]).map(t => (
          <button
            key={t.key}
            onClick={() => setSub(t.key)}
            style={{
              padding: '8px 18px',
              background: sub === t.key ? 'var(--ink-dark)' : 'transparent',
              color: sub === t.key ? '#f0ebe0' : 'var(--muted)',
              border: 'none',
              fontFamily: 'var(--font-jb)',
              fontSize: 11,
              letterSpacing: '.12em',
              fontWeight: sub === t.key ? 700 : 500,
              cursor: 'pointer',
              transition: 'all .15s',
            }}>
            {t.label.toUpperCase()}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        {sub === 'pipeline' ? <PipelineView /> : <GraphView />}
      </div>
    </div>
  );
}
