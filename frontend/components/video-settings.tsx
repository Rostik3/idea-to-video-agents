'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export interface VideoSettings {
  model: string;
  aspectRatio: string;
  resolution: string;
  durationSec: number;
  audio: boolean;
  firstFrames: boolean;
}

interface ModelOption {
  id: string;
  label: string;
  aspectRatios: string[] | null;
  resolutions: string[] | null;
  /** Clip length range; `allowed` when the model only renders fixed lengths (e.g. Hailuo: 6 or 10). */
  durationSec: { min: number; max: number; allowed: number[] | null };
  /** null = the model makes silent video. */
  audio: { priceNote: string | null } | null;
}

interface Quote {
  clips: number[];
  usd: number | null;
  maxUsd: number | null;
  framesUsd: number | null;
  source: 'rate' | 'estimate-api' | 'mock' | 'unavailable';
  problems: string[];
}

const RESOLUTIONS = ['480p', '720p', '1080p'];

/**
 * Model, resolution and episode length picked before any video is paid for, with a live price.
 * Calls onChange with the settings, or null while the combination is invalid.
 */
export function VideoSettingsForm({ onChange }: { onChange: (settings: VideoSettings | null) => void }) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [settings, setSettings] = useState<VideoSettings | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ defaults: VideoSettings; models: ModelOption[] }>('/video/options').then((o) => {
      setModels(o.models);
      setSettings(o.defaults);
    });
  }, []);

  // Re-price shortly after the last change (Hailuo-style models call Higgsfield's free /estimate).
  useEffect(() => {
    if (!settings) return;
    setLoading(true);
    const timer = setTimeout(() => {
      api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify(settings) })
        .then((q) => {
          setQuote(q);
          onChange(q.problems.length ? null : settings);
        })
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [settings, onChange]);

  if (!settings) return <p className="text-sm text-muted">Loading video options…</p>;
  const model = models.find((m) => m.id === settings.model);
  const update = (patch: Partial<VideoSettings>) => setSettings({ ...settings, ...patch });

  const selectModel = (id: string) => {
    const next = models.find((m) => m.id === id);
    if (!next) return;
    // Keep the current choices where the new model supports them.
    update({
      model: id,
      aspectRatio: next.aspectRatios?.includes(settings.aspectRatio) ? settings.aspectRatio : (next.aspectRatios?.[0] ?? settings.aspectRatio),
      resolution: next.resolutions?.includes(settings.resolution) ? settings.resolution : (next.resolutions?.[0] ?? settings.resolution),
      durationSec: next.durationSec.allowed
        ? next.durationSec.allowed.reduce((best, d) => (Math.abs(d - settings.durationSec) < Math.abs(best - settings.durationSec) ? d : best))
        : Math.min(next.durationSec.max, Math.max(next.durationSec.min, settings.durationSec)),
      audio: next.audio ? settings.audio : false,
    });
  };

  const field = 'rounded-md border border-line bg-panel px-2 py-1.5 text-sm';
  return (
    <div className="rounded-sm bg-panel p-4">
      <h3 className="mb-3 text-sm font-bold">Video settings</h3>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Model</span>
          <select className={field} value={settings.model} onChange={(e) => selectModel(e.target.value)}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Resolution</span>
          <select
            className={field}
            value={model?.resolutions ? settings.resolution : ''}
            disabled={!model?.resolutions}
            onChange={(e) => update({ resolution: e.target.value })}
          >
            {model?.resolutions ? RESOLUTIONS.filter((r) => model.resolutions!.includes(r)).map((r) => <option key={r}>{r}</option>) : <option value="">fixed by model</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Clip length (s)</span>
          {model?.durationSec.allowed ? (
            <select className={field} value={settings.durationSec} onChange={(e) => update({ durationSec: Number(e.target.value) })}>
              {model.durationSec.allowed.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="number"
              className={`${field} w-24`}
              min={model?.durationSec.min}
              max={model?.durationSec.max}
              value={settings.durationSec}
              onChange={(e) => update({ durationSec: Number(e.target.value) || 0 })}
            />
          )}
        </label>
        {model?.aspectRatios && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">Aspect ratio</span>
            <select className={field} value={settings.aspectRatio} onChange={(e) => update({ aspectRatio: e.target.value })}>
              {model.aspectRatios.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className={`mt-3 flex items-center gap-2 text-sm ${model?.audio ? '' : 'opacity-50'}`}>
        <input type="checkbox" checked={settings.audio} disabled={!model?.audio} onChange={(e) => update({ audio: e.target.checked })} />
        Built-in audio: dialogue voiced and lip-synced by the model, plus ambient sound
        <span className="text-muted">({model?.audio ? (model.audio.priceNote ?? 'priced by the model') : 'not available on this model'})</span>
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={settings.firstFrames} onChange={(e) => update({ firstFrames: e.target.checked })} />
        Approve a still first frame per shot before paying for video
        {settings.firstFrames && quote?.framesUsd != null && <span className="text-muted">(≈ ${quote.framesUsd.toFixed(3)} for all frames)</span>}
      </label>

      <div className="mt-3 text-sm">
        {quote?.problems.length ? (
          <span className="text-tally">Not supported: {quote.problems.join('; ')}</span>
        ) : quote ? (
          <span className={loading ? 'opacity-50' : ''}>
            <span className="font-semibold">{quote.usd === null ? 'Price unavailable' : `≈ $${quote.usd.toFixed(2)}`}</span>
            <span className="text-muted">
              {' '}
              for one {quote.clips[0]}&nbsp;s clip
              {quote.maxUsd !== null && quote.maxUsd > (quote.usd ?? 0) && `, up to $${quote.maxUsd.toFixed(2)} if the quality check regenerates it`}
              {quote.source === 'mock' && ' (mock provider, free)'}
            </span>
          </span>
        ) : (
          <span className="text-muted">Calculating price…</span>
        )}
      </div>
    </div>
  );
}
