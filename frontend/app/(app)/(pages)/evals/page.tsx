'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Button, Card, PageTitle } from '@/components/ui';

interface SuiteRun {
  suite_run: string;
  total: number;
  passed: number;
  cases: {
    caseId: string;
    passed: boolean;
    scores: { checks: Record<string, boolean>; judgeAvg: number | null; judge: { rationale: string } | null; latencyMs: number };
    details: { idea: string; rejected?: string; title?: string; error?: string };
  }[];
}

export default function EvalsPage() {
  const [runs, setRuns] = useState<SuiteRun[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => api<SuiteRun[]>('/evals').then(setRuns);
  useEffect(() => void load(), []);

  const run = async () => {
    setBusy(true);
    await api('/evals/run', { method: 'POST' }).finally(() => setBusy(false));
    load();
  };

  return (
    <>
      <PageTitle sub="Golden cases scored with deterministic checks and an LLM judge, tracked over time.">Evals</PageTitle>
    <div className="space-y-5">
      <Card
        title="Evaluation suite"
        right={
          <Button onClick={run} disabled={busy}>
            {busy ? 'Running (≈1-2 min)…' : 'Run golden set'}
          </Button>
        }
      >
        <p className="text-sm text-muted">
          Golden ideas run through guardrail → showrunner → screenwriter → continuity. Each case gets deterministic checks (guardrail verdict, required
          characters, output guardrails, continuity) plus an LLM-as-judge score (canon, premise, craft; pass ≥ 3.5/5).
        </p>
      </Card>
      {runs.map((r) => (
        <Card key={r.suite_run} title={new Date(r.suite_run).toLocaleString()} right={<Badge tone={r.passed === r.total ? 'completed' : 'failed'}>{`${r.passed}/${r.total} passed`}</Badge>}>
          <table className="w-full text-sm">
            <tbody>
              {r.cases.map((c) => (
                <tr key={c.caseId} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <Badge tone={c.passed ? 'completed' : 'failed'}>{c.passed ? 'pass' : 'fail'}</Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-medium">{c.caseId}</div>
                    <div className="text-xs text-muted">{c.details.title ?? c.details.rejected ?? c.details.error}</div>
                  </td>
                  <td className="py-2 pr-3 tabular-nums text-xs">
                    {Object.entries(c.scores.checks).map(([k, v]) => (
                      <div key={k}>
                        {v ? '✓' : '✗'} {k}
                      </div>
                    ))}
                  </td>
                  <td className="py-2 pr-3 tabular-nums text-xs">{c.scores.judgeAvg != null ? `judge ${c.scores.judgeAvg.toFixed(2)}` : '-'}</td>
                  <td className="max-w-sm py-2 text-xs text-muted">{c.scores.judge?.rationale}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
    </div>
    </>
  );
}
