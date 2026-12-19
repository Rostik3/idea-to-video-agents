'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, PageTitle } from '@/components/ui';

interface Insights {
  intents: { intent: string; runs: number; reviewed: number; unchanged_rate: number | null; avg_cost: number; automated: boolean }[];
  clusters: { size: number; dominantIntent: string; examples: string[] }[];
  policy: { enabled: boolean; minReviewedRuns: number; minUnchangedRate: number };
}

export default function InsightsPage() {
  const [data, setData] = useState<Insights | null>(null);
  useEffect(() => void api<Insights>('/insights').then(setData), []);
  if (!data) return <p className="text-muted">Loading…</p>;

  return (
    <>
      <PageTitle sub="What people ask the agents for, and which kinds of request are approved automatically.">Insights</PageTitle>
    <div className="space-y-5">
      <Card title="Request intents & automation">
        {!data.policy.enabled && (
          <p className="mb-3 rounded-xl bg-raised px-3.5 py-2.5 text-sm text-soft">
            Auto-approval is off in{' '}
            <a href="/settings" className="font-semibold text-fg underline">
              Settings
            </a>
            : every script waits for your review.
          </p>
        )}
        <p className="mb-3 text-sm text-muted">
          An intent is automated (human review is skipped) once at least {data.policy.minReviewedRuns} reviewed scripts were approved without edits at a
          rate of at least {data.policy.minUnchangedRate * 100}%.
        </p>
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="font-normal">Intent</th>
              <th className="font-normal">Runs</th>
              <th className="font-normal">Reviewed</th>
              <th className="font-normal">Approved unchanged</th>
              <th className="font-normal">Avg cost</th>
              <th className="font-normal">Mode</th>
            </tr>
          </thead>
          <tbody>
            {data.intents.map((i) => (
              <tr key={i.intent} className="border-t border-line">
                <td className="py-2">{i.intent}</td>
                <td>{i.runs}</td>
                <td>{i.reviewed}</td>
                <td>{i.unchanged_rate == null ? '-' : `${Math.round(i.unchanged_rate * 100)}%`}</td>
                <td className="tabular-nums">${(i.avg_cost ?? 0).toFixed(4)}</td>
                <td>{i.automated ? <Badge tone="completed">automated</Badge> : <Badge tone="awaiting_approval">human review</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Recurring request patterns (embedding clusters)">
        {data.clusters.length === 0 && <p className="text-sm text-muted">Not enough similar requests yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {data.clusters.map((c, idx) => (
            <div key={idx} className="rounded-lg border border-line p-3 text-sm">
              <div className="mb-1 flex justify-between">
                <Badge tone="intent">{c.dominantIntent}</Badge>
                <span className="text-muted">{c.size} requests</span>
              </div>
              <ul className="list-disc pl-4 text-muted">
                {c.examples.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>
    </div>
    </>
  );
}
