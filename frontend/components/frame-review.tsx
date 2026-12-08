'use client';

import { useEffect, useState } from 'react';
import { API, api, type Shot } from '@/lib/api';
import { Button, Card } from '@/components/ui';
import type { VideoSettings } from '@/components/video-settings';

interface Quote {
  usd: number | null;
  framesUsd: number | null;
  clips: number[];
}

/**
 * Second approval gate: every first frame is shown before any video is paid for. The producer approves them,
 * or ticks frames to redo (with an optional note that is added to that frame's prompt).
 */
export function FrameReviewPanel({ runId, shots, videoSettings, onDone }: { runId: string; shots: Shot[]; videoSettings: VideoSettings; onDone: () => void }) {
  const [redo, setRedo] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify(videoSettings) }).then(setQuote);
  }, [videoSettings]);

  const failed = shots.filter((s) => s.frame?.status === 'failed');
  const redoIds = Object.keys(redo);
  const perFrame = quote?.framesUsd != null && quote.clips.length ? quote.framesUsd / quote.clips.length : null;

  const send = async (regenerate: { shotId: string; note?: string }[]) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/runs/${runId}/decision`, { method: 'POST', body: JSON.stringify({ regenerate }) });
      onDone();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Card tone="action" title="Check the first frames" right={<span className="text-sm text-muted">Video is only paid for after you approve</span>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {shots.map((s) => {
          const marked = s.shotId in redo;
          return (
            <div key={s.shotId} className={`rounded-sm border-2 bg-panel p-2 text-sm ${marked ? 'border-caution' : 'border-transparent'}`}>
              {s.frame?.url ? (
                <img src={`${API}${s.frame.url}`} alt={`${s.shotId} first frame`} className="mb-2 w-full rounded-sm" />
              ) : (
                <div className="mb-2 rounded-sm bg-tally/10 p-3 text-xs text-tally">This frame failed ({s.frame?.error ?? 'no reason given'}). It is generated again when you continue.</div>
              )}
              <div className="flex items-center gap-2">
                <span className="font-bold">{s.shotId}</span>
                <span className="min-w-0 truncate text-xs text-muted">
                  Version {s.frame?.attempt}, {s.durationSec}&nbsp;s, {s.camera}
                  {s.frame?.character && `, ${s.frame.character}'s Soul ID`}
                </span>
                {s.frame?.url && (
                  <label className="ml-auto flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={marked}
                      onChange={(e) =>
                        setRedo((r) => {
                          const next = { ...r };
                          if (e.target.checked) next[s.shotId] = '';
                          else delete next[s.shotId];
                          return next;
                        })
                      }
                    />
                    Redo this frame
                  </label>
                )}
              </div>
              {marked && (
                <input
                  className="mt-2 w-full rounded border border-line px-2 py-1 text-xs"
                  placeholder="What should change? e.g. make it night…"
                  value={redo[s.shotId]}
                  onChange={(e) => setRedo((r) => ({ ...r, [s.shotId]: e.target.value }))}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {redoIds.length > 0 || failed.length > 0 ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => send(redoIds.map((shotId) => ({ shotId, note: redo[shotId] || undefined })))}
          >
            Redo {redoIds.length + failed.length} frame(s){perFrame != null && ` (≈ $${(perFrame * (redoIds.length + failed.length)).toFixed(3)})`}
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => send([])}>
            Approve frames & make the clip{quote?.usd != null && ` (≈ $${quote.usd.toFixed(2)})`}
          </Button>
        )}
        {error && <span className="text-sm text-tally">{error}</span>}
      </div>
    </Card>
  );
}
