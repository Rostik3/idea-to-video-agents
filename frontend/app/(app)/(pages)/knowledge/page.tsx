'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useWorld, WorldSelect } from '@/components/world-select';
import { Badge, Button, Card, PageTitle } from '@/components/ui';
import { KnowledgeGraph, type GraphData } from '@/components/knowledge-graph';

interface SearchResult {
  hits: { chunkId: number; title: string; department: string; content: string; score: number; via: string[] }[];
  entities: string[];
  graphFacts: { source: string; relation: string; target: string }[];
}
interface Entity {
  name: string;
  type: string;
  description: string;
  facts: { source: string; relation: string; target: string }[];
}
interface Doc {
  id: number;
  title: string;
  department: string;
  chunks: number;
}

export default function KnowledgePage() {
  const [graph, setGraph] = useState<GraphData>({ nodes: [], links: [] });
  const [docs, setDocs] = useState<Doc[]>([]);
  const [query, setQuery] = useState('Who is afraid of water?');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [newDoc, setNewDoc] = useState({ title: '', department: 'story', content: '' });
  const [busy, setBusy] = useState(false);
  const { worlds, world, select: selectWorld } = useWorld();
  const w = encodeURIComponent(world ?? '');

  // Everything on this page is one story world's knowledge base.
  const load = () => {
    if (!world) return;
    api<GraphData>(`/knowledge/graph?world=${w}`).then(setGraph);
    api<Doc[]>(`/knowledge/documents?world=${w}`).then(setDocs);
    setResult(null);
    setEntity(null);
  };
  useEffect(load, [world]); // eslint-disable-line react-hooks/exhaustive-deps

  const search = async () => setResult(await api<SearchResult>(`/knowledge/search?world=${w}&q=${encodeURIComponent(query)}`));
  const select = async (name: string) => setEntity(await api<Entity>(`/knowledge/entities/${encodeURIComponent(name)}?world=${w}`));
  const ingest = async () => {
    setBusy(true);
    await api('/knowledge/documents', { method: 'POST', body: JSON.stringify({ ...newDoc, world }) }).finally(() => setBusy(false));
    setNewDoc({ title: '', department: 'story', content: '' });
    load();
  };

  return (
    <>
      <PageTitle sub="Each story world's canon: its bible, the knowledge graph and what past episodes established.">Knowledge</PageTitle>
    <div className="space-y-4">
      <WorldSelect worlds={worlds} world={world} onSelect={selectWorld} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Knowledge graph" right={<span className="text-sm text-muted">{graph.nodes.length} entities, {graph.links.length} relations</span>}>
            <KnowledgeGraph data={graph} onSelect={select} />
          </Card>

          <Card title="Hybrid search (vector + keyword + graph)">
            <div className="flex gap-2">
              <input
                className="flex-1 rounded-lg border border-line px-3 py-1.5 text-sm focus:border-ink"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && search()}
              />
              <Button onClick={search}>Search</Button>
            </div>
            {result && (
              <div className="mt-4 space-y-3 text-sm">
                {result.hits.map((h) => (
                  <div key={h.chunkId} className="rounded-lg border border-line p-3">
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                      <span>{h.title}</span>
                      <Badge tone="dept">{h.department}</Badge>
                      {h.via.map((v) => (
                        <Badge key={v} tone="via">
                          {v}
                        </Badge>
                      ))}
                      <span className="ml-auto tabular-nums">RRF {h.score.toFixed(4)}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{h.content}</p>
                  </div>
                ))}
                {result.graphFacts.length > 0 && (
                  <div>
                    <div className="mb-1 text-xs text-muted">Graph expansion from: {result.entities.join(', ')}</div>
                    <ul className="tabular-nums text-xs">
                      {result.graphFacts.map((f, i) => (
                        <li key={i}>
                          ({f.source}) -[{f.relation}]→ ({f.target})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          {entity && (
            <Card title={entity.type}>
              <h3 className="font-semibold">{entity.name}</h3>
              <p className="mt-1 text-sm text-muted">{entity.description}</p>
              <ul className="mt-2 tabular-nums text-xs">
                {entity.facts.map((f, i) => (
                  <li key={i}>
                    {f.source} -[{f.relation}]→ {f.target}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Documents">
            <ul className="space-y-1 text-sm">
              {docs.map((d) => (
                <li key={d.id} className="flex justify-between">
                  <span>{d.title}</span>
                  <span className="text-muted">
                    {d.department}, {d.chunks} chunks
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Add document">
            <input
              className="mb-2 w-full rounded-lg border border-line px-3 py-1.5 text-sm"
              placeholder="Title"
              value={newDoc.title}
              onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
            />
            <input
              className="mb-2 w-full rounded-lg border border-line px-3 py-1.5 text-sm"
              placeholder="Department (story, art, sound…)"
              value={newDoc.department}
              onChange={(e) => setNewDoc({ ...newDoc, department: e.target.value })}
            />
            <textarea
              className="h-32 w-full rounded-lg border border-line p-2 text-sm"
              placeholder="Content — entities and relations are extracted and resolved against the graph"
              value={newDoc.content}
              onChange={(e) => setNewDoc({ ...newDoc, content: e.target.value })}
            />
            <Button className="mt-2" disabled={busy || !newDoc.title || !newDoc.content} onClick={ingest}>
              {busy ? 'Ingesting…' : 'Ingest'}
            </Button>
          </Card>
        </div>
      </div>
    </div>
    </>
  );
}
