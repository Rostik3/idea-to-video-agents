'use client';

import { useState } from 'react';
import { api, type CanonNote, type Script } from '@/lib/api';
import { RESOLUTIONS, useVideoSettings } from '@/lib/video';
import { sceneTimes, two } from '@/lib/format';
import { Button, money } from '@/components/ui';

const MAX_LINE = 220;
type Issue = { sceneId: string; problem: string; suggestedFix?: string };

/** Gate 1: read the scenes, fix lines in place, pick the video settings with a live price, then approve or send back. */
export function ScriptReview({
  runId,
  script,
  issues,
  canonNotes = [],
  maxAttempts,
  onDone,
}: {
  runId: string;
  script: Script;
  issues: Issue[];
  /** Continuity problems the writers already fixed: shown in green, nothing to do. */
  canonNotes?: CanonNote[];
  /** The world's QC tries, for the "if QC regenerates" bound. */
  maxAttempts?: number;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<Script>(script);
  const [editing, setEditing] = useState<{ scene: number; line: number; text: string } | null>(null);
  const [sendBack, setSendBack] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useVideoSettings(maxAttempts);
  const changed = JSON.stringify(draft) !== JSON.stringify(script);
  // Scene lengths follow the clip length picked in Generation.
  const times = sceneTimes(draft.scenes, video.settings?.durationSec || 0);

  const send = async (body: object) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/runs/${runId}/decision`, { method: 'POST', body: JSON.stringify(body) });
      onDone();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const saveLine = () => {
    if (!editing) return;
    setDraft((d) => ({
      ...d,
      scenes: d.scenes.map((s, i) =>
        i !== editing.scene ? s : { ...s, dialogue: s.dialogue.map((l, j) => (j === editing.line ? { ...l, line: editing.text.trim() } : l)) },
      ),
    }));
    setEditing(null);
  };

  return (
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Scenes" className="grid min-w-0 flex-[999_1_540px] grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-4">
        {draft.logline && <p className="col-span-full text-base text-soft italic">{draft.logline}</p>}
        {draft.scenes.map((s, si) => {
          const editingHere = editing?.scene === si;
          const notes = issues.filter((i) => i.sceneId === s.sceneId);
          const fixed = canonNotes.filter((n) => n.sceneId === s.sceneId);
          const secs = times[si]?.durationSec;
          return (
            <article key={s.sceneId} className={`flex flex-col gap-3 rounded-[18px] border bg-panel p-4.5 ${editingHere ? 'border-accent' : 'border-line'}`}>
              <div className="flex items-center gap-3">
                <span className="font-display text-[34px] leading-none font-extrabold text-accent">{two(si + 1)}</span>
                <div className="flex min-w-0 flex-col">
                  <h2 className="text-[15px] font-semibold">{s.location}</h2>
                  <span className="text-xs text-muted">
                    {secs ? <span className="tabular-nums">{secs} s · </span> : null}
                    {s.characters.length ? s.characters.join(', ') : 'No characters'}
                    {s.dialogue.length === 0 && ' · no dialogue'}
                  </span>
                </div>
              </div>
              <p className="leading-normal text-soft">{s.action}</p>
              {s.dialogue.map((d, li) =>
                editingHere && editing.line === li ? (
                  <div key={li} className="flex flex-col gap-2 rounded-xl border border-accent bg-raised p-3">
                    <label htmlFor={`line-${si}-${li}`} className="text-xs font-bold text-accent uppercase">
                      {d.character} · editing
                    </label>
                    <textarea
                      id={`line-${si}-${li}`}
                      rows={2}
                      autoFocus
                      value={editing.text}
                      onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditing(null);
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveLine();
                      }}
                      className="resize-none border-0 p-0 text-[15px] leading-snug outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-xs tabular-nums ${editing.text.length > MAX_LINE ? 'text-tally-soft' : 'text-muted'}`}>
                        {editing.text.length}/{MAX_LINE}
                        {editing.text.length > MAX_LINE ? ' · too long for one subtitle' : ' · fits one subtitle'}
                      </span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setEditing(null)} className="rounded-lg bg-line px-3 py-1.5 text-xs font-semibold">
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveLine}
                          disabled={!editing.text.trim() || editing.text.length > MAX_LINE}
                          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent disabled:opacity-40"
                        >
                          Save line
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key={li} className="flex flex-col gap-1.5 rounded-xl bg-raised p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-soft uppercase">{d.character}</span>
                      <span className="flex items-center gap-2">
                        <span className={`tabular-nums ${d.line.length > MAX_LINE ? 'text-tally-soft' : 'text-muted'}`}>
                          {d.line.length}/{MAX_LINE}
                        </span>
                        <button
                          type="button"
                          aria-label={`Edit ${d.character}'s line in scene ${si + 1}`}
                          onClick={() => setEditing({ scene: si, line: li, text: d.line })}
                          className="grid h-7 w-7 place-items-center rounded-lg text-soft hover:bg-line hover:text-fg"
                        >
                          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <path d="M4 20h4L19 9l-4-4L4 16z" />
                          </svg>
                        </button>
                      </span>
                    </div>
                    <span className="text-[15px] leading-snug">{d.line}</span>
                  </div>
                ),
              )}
              {fixed.map((n) => (
                <div key={n.problem} className="flex items-start gap-2 text-[13px] leading-snug text-soft">
                  <span className="shrink-0 rounded-md bg-lime-wash px-1.5 py-0.5 text-[11px] font-bold text-accent">CANON</span>
                  <span>
                    {n.fix}
                    <span className="text-muted"> Fixed by the writers before you saw it: {n.problem}</span>
                  </span>
                </div>
              ))}
              {notes.map((n) => (
                <div key={n.problem} className="flex items-start gap-2 text-[13px] leading-snug text-soft">
                  <span className="shrink-0 rounded-md bg-caution-wash px-1.5 py-0.5 text-[11px] font-bold text-caution">CONTINUITY</span>
                  <span>
                    {n.problem}
                    {n.suggestedFix && <span className="text-muted"> Suggested: {n.suggestedFix}</span>}
                  </span>
                </div>
              ))}
            </article>
          );
        })}
      </section>

      <aside aria-labelledby="gen-h" className="flex max-w-[380px] flex-[1_1_320px] flex-col gap-4 rounded-[20px] border border-line bg-panel p-5">
        <h2 id="gen-h" className="text-[15px] font-semibold">
          Generation
        </h2>
        <GenerationControls video={video} />

        {error && (
          <span role="alert" className="text-xs text-tally-soft">
            {error}
          </span>
        )}
        <button
          type="button"
          disabled={!video.valid || busy || !!editing}
          onClick={() => send({ approved: true, videoSettings: video.settings, ...(changed ? { editedScript: draft } : {}) })}
          className="rounded-[14px] bg-accent p-[15px] text-base font-bold text-on-accent hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? 'Sending…' : changed ? 'Approve script with my edits' : 'Approve script'}
        </button>
        {sendBack ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="sr-comment" className="text-[13px] font-semibold">
              What should the writers change?
            </label>
            <textarea
              id="sr-comment"
              rows={3}
              autoFocus
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="e.g. Make Theo warmer in scene 2. He's scared for her, not angry."
              className="resize-y rounded-xl border border-accent bg-bg p-3"
            />
            <div className="flex gap-2">
              <Button variant="light" className="flex-1" disabled={!feedback.trim() || busy} onClick={() => send({ approved: false, feedback })}>
                Send back
              </Button>
              <Button variant="ghost" onClick={() => setSendBack(false)}>
                Cancel
              </Button>
            </div>
            <span className="text-xs text-muted">Rewriting only costs the writers&apos; Claude calls. You&apos;ll review the new draft here.</span>
          </div>
        ) : (
          <Button variant="ghost" className="rounded-[14px] py-3" onClick={() => setSendBack(true)}>
            Send back with a comment
          </Button>
        )}
      </aside>
    </div>
  );
}

/** Model, resolution, clip length, aspect ratio, audio and first frames, with the price of what you're approving. */
export function GenerationControls({ video }: { video: ReturnType<typeof useVideoSettings> }) {
  const { settings, model, models, update, selectModel, quote, pricing } = video;
  if (!settings) return <p className="text-muted">Loading video options…</p>;
  const field = 'rounded-xl border border-line bg-raised px-3 py-2.5';
  const shapes = model?.aspectRatios ?? [];
  const framesUsd = settings.firstFrames ? (quote?.framesUsd ?? null) : 0;
  const total = quote?.usd != null && framesUsd != null ? quote.usd + framesUsd : null;

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="sr-model" className="text-xs text-muted">
          Model
        </label>
        <select id="sr-model" className={`${field} font-semibold`} value={settings.model} onChange={(e) => selectModel(e.target.value)}>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="sr-res" className="text-xs text-muted">
            Resolution
          </label>
          <select
            id="sr-res"
            className={field}
            value={model?.resolutions ? settings.resolution : ''}
            disabled={!model?.resolutions}
            onChange={(e) => update({ resolution: e.target.value })}
          >
            {model?.resolutions ? (
              RESOLUTIONS.filter((r) => model.resolutions!.includes(r)).map((r) => <option key={r}>{r}</option>)
            ) : (
              <option value="">Fixed by model</option>
            )}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="sr-len" className="text-xs text-muted">
            Clip length
          </label>
          {model?.durationSec.allowed ? (
            <select id="sr-len" className={field} value={settings.durationSec} onChange={(e) => update({ durationSec: Number(e.target.value) })}>
              {model.durationSec.allowed.map((d) => (
                <option key={d} value={d}>
                  {d} s
                </option>
              ))}
            </select>
          ) : (
            <input
              id="sr-len"
              type="number"
              className={`${field} tabular-nums`}
              min={model?.durationSec.min}
              max={model?.durationSec.max}
              value={settings.durationSec}
              onChange={(e) => update({ durationSec: Number(e.target.value) || 0 })}
            />
          )}
        </div>
      </div>
      {shapes.length > 0 && (
        <div role="group" aria-label="Aspect ratio" className="grid grid-cols-3 gap-2">
          {shapes.map((a) => {
            const on = settings.aspectRatio === a;
            const [w, h] = a.split(':').map(Number);
            const scale = 24 / Math.max(w, h);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() => update({ aspectRatio: a })}
                className={`flex flex-col items-center gap-1.5 rounded-xl border-2 bg-raised px-1.5 py-2.5 text-[13px] ${on ? 'border-accent font-semibold text-fg' : 'border-line text-soft'}`}
              >
                <span className="grid h-6 place-items-center">
                  <span aria-hidden="true" className={`rounded-[3px] border-2 ${on ? 'border-accent' : 'border-muted'}`} style={{ width: w * scale, height: h * scale }} />
                </span>
                {a}
              </button>
            );
          })}
        </div>
      )}
      <Toggle
        label="Audio and voices"
        hint={model?.audio ? (model.audio.priceNote ?? 'Dialogue voiced and lip-synced by the model') : 'This model makes silent video'}
        on={settings.audio}
        disabled={!model?.audio}
        onChange={(audio) => update({ audio })}
      />
      <Toggle
        label="Approve first frames"
        hint="A still frame per shot to check before any video is paid for"
        on={settings.firstFrames}
        onChange={(firstFrames) => update({ firstFrames })}
      />

      <div className={`flex flex-col gap-2 rounded-2xl bg-bg p-4 tabular-nums ${pricing ? 'opacity-60' : ''}`} aria-live="polite">
        {quote?.problems.length ? (
          <span className="text-[13px] text-tally-soft">Not supported: {quote.problems.join('; ')}</span>
        ) : (
          <>
            <span className="text-xs text-muted">{settings.firstFrames ? `You pay next · ${quote?.clips.length ?? '…'} first frames` : 'You pay on approval · video'}</span>
            <span className="font-display text-[54px] leading-none font-extrabold tracking-[-0.03em]">
              {quote ? money(settings.firstFrames ? quote.framesUsd : quote.usd, settings.firstFrames ? 3 : 2) : '…'}
            </span>
            {settings.firstFrames && (
              <div className="mt-1 flex justify-between border-t border-line pt-2 text-[13px] text-soft">
                <span>Video after frame review</span>
                <span>{money(quote?.usd)}</span>
              </div>
            )}
            <div className="flex justify-between text-[13px] text-soft">
              <span>Clip estimate</span>
              <span className="font-semibold text-fg">{money(total)}</span>
            </div>
            {quote?.maxUsd != null && quote.usd != null && quote.maxUsd > quote.usd && (
              <div className="flex justify-between text-[13px] text-muted">
                <span>If QC regenerates</span>
                <span>up to {money(quote.maxUsd)}</span>
              </div>
            )}
            {quote?.source === 'mock' && <span className="text-xs text-caution">Mock provider: no video is paid for.</span>}
            {quote?.source === 'unavailable' && <span className="text-xs text-muted">Higgsfield didn&apos;t return a price for this combination.</span>}
          </>
        )}
      </div>
    </>
  );
}

function Toggle({ label, hint, on, disabled, onChange }: { label: string; hint: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex items-center justify-between gap-3 rounded-xl border border-line bg-raised px-3 py-2.5 text-left disabled:opacity-50"
    >
      <span className="flex flex-col gap-0.5">
        <span>{label}</span>
        <span className="text-xs text-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={`flex h-[22px] w-10 shrink-0 rounded-full p-[3px] ${on ? 'justify-end bg-accent' : 'justify-start bg-line'}`}>
        <span className={`h-4 w-4 rounded-full ${on ? 'bg-on-accent' : 'bg-muted'}`} />
      </span>
    </button>
  );
}
