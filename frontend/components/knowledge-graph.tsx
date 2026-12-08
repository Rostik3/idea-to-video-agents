'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false });

const TYPE_COLORS: Record<string, string> = {
  character: '#f0b04f',
  location: '#5fb3d9',
  object: '#a78bfa',
  organization: '#34d399',
  event: '#f472b6',
  rule: '#f87171',
};

export interface GraphData {
  nodes: { id: string; type: string; description: string }[];
  links: { source: string; target: string; relation: string }[];
}

export function KnowledgeGraph({ data, onSelect }: { data: GraphData; onSelect: (name: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="overflow-hidden rounded-lg border border-line">
      <ForceGraph2D
        graphData={structuredClone(data)}
        width={width}
        height={420}
        backgroundColor="rgba(0,0,0,0)"
        nodeLabel={(n) => `${(n as GraphData['nodes'][number]).id}: ${(n as GraphData['nodes'][number]).description}`}
        nodeColor={(n) => TYPE_COLORS[(n as GraphData['nodes'][number]).type] ?? '#999'}
        linkLabel={(l) => (l as unknown as GraphData['links'][number]).relation}
        linkColor={() => 'rgba(150,150,150,0.5)'}
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={1}
        onNodeClick={(n) => onSelect(String(n.id))}
        nodeCanvasObjectMode={() => 'after'}
        nodeCanvasObject={(node, ctx, scale) => {
          ctx.font = `${11 / scale}px sans-serif`;
          ctx.fillStyle = '#9a978f';
          ctx.textAlign = 'center';
          ctx.fillText(String(node.id), node.x ?? 0, (node.y ?? 0) + 10 / scale);
        }}
      />
      <div className="flex flex-wrap gap-3 border-t border-line px-3 py-2 text-xs text-muted">
        {Object.entries(TYPE_COLORS).map(([t, c]) => (
          <span key={t} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: c }} />
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
