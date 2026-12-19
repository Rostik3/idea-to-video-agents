'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

export interface VideoSettings {
  model: string;
  aspectRatio: string;
  resolution: string;
  durationSec: number;
  audio: boolean;
  firstFrames: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  aspectRatios: string[] | null;
  resolutions: string[] | null;
  /** Clip length range; `allowed` when the model only renders fixed lengths (e.g. Hailuo: 6 or 10). */
  durationSec: { min: number; max: number; allowed: number[] | null };
  /** null = the model makes silent video. */
  audio: { priceNote: string | null } | null;
}

export interface Quote {
  clips: number[];
  usd: number | null;
  maxUsd: number | null;
  framesUsd: number | null;
  source: 'rate' | 'estimate-api' | 'mock' | 'unavailable';
  problems: string[];
}

export interface VideoOptions {
  provider: string;
  defaults: VideoSettings;
  models: ModelOption[];
}

export const RESOLUTIONS = ['480p', '720p', '1080p'];

/** Model and shape picked on Home before a run starts; the script review opens with them. */
const PREFS_KEY = 'imastudio.videoPrefs';
type Prefs = Partial<Pick<VideoSettings, 'model' | 'aspectRatio'>>;

export const savePrefs = (prefs: Prefs) => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
};

export const loadPrefs = (): Prefs => {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs;
  } catch {
    return {};
  }
};

let optionsCache: Promise<VideoOptions> | null = null;
export const videoOptions = () => (optionsCache ??= api<VideoOptions>('/video/options').catch((e) => ((optionsCache = null), Promise.reject(e))));

/** Moves settings onto `model`, keeping each current choice where the new model supports it. */
export function fitToModel(settings: VideoSettings, next: ModelOption): VideoSettings {
  return {
    ...settings,
    model: next.id,
    aspectRatio: next.aspectRatios?.includes(settings.aspectRatio) ? settings.aspectRatio : (next.aspectRatios?.[0] ?? settings.aspectRatio),
    resolution: next.resolutions?.includes(settings.resolution) ? settings.resolution : (next.resolutions?.[0] ?? settings.resolution),
    durationSec: next.durationSec.allowed
      ? next.durationSec.allowed.reduce((best, d) => (Math.abs(d - settings.durationSec) < Math.abs(best - settings.durationSec) ? d : best))
      : Math.min(next.durationSec.max, Math.max(next.durationSec.min, settings.durationSec)),
    audio: next.audio ? settings.audio : false,
  };
}

/**
 * Video settings with a live price. `valid` is false while the combination is unsupported or still being priced.
 */
export function useVideoSettings(maxAttempts?: number) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [settings, setSettings] = useState<VideoSettings | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pricing, setPricing] = useState(false);

  useEffect(() => {
    videoOptions().then((o) => {
      setModels(o.models);
      let start = o.defaults;
      const prefs = loadPrefs();
      const preferred = o.models.find((m) => m.id === prefs.model);
      if (preferred) start = fitToModel(start, preferred);
      const model = o.models.find((m) => m.id === start.model);
      if (prefs.aspectRatio && model?.aspectRatios?.includes(prefs.aspectRatio)) start = { ...start, aspectRatio: prefs.aspectRatio };
      setSettings(start);
    });
  }, []);

  // Re-price shortly after the last change (Hailuo-style models call Higgsfield's free /estimate).
  useEffect(() => {
    if (!settings) return;
    setPricing(true);
    const timer = setTimeout(() => {
      api<Quote>('/video/quote', { method: 'POST', body: JSON.stringify({ ...settings, maxAttempts }) })
        .then(setQuote)
        .finally(() => setPricing(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [settings, maxAttempts]);

  const update = useCallback((patch: Partial<VideoSettings>) => setSettings((s) => (s ? { ...s, ...patch } : s)), []);
  const selectModel = useCallback(
    (id: string) => {
      const next = models.find((m) => m.id === id);
      if (next) setSettings((s) => (s ? fitToModel(s, next) : s));
    },
    [models],
  );

  const model = models.find((m) => m.id === settings?.model);
  const valid = !!settings && !!quote && !pricing && quote.problems.length === 0;
  return { models, model, settings, update, selectModel, quote, pricing, valid };
}
