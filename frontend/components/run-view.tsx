'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { API, api, type RunDetail, type RunEvent, type Script } from '@/lib/api';
import { Badge, Button, Card } from '@/components/ui';
import { VideoSettingsForm, type VideoSettings } from '@/components/video-settings';
import { VideoProgress } from '@/components/video-progress';
import { FrameReviewPanel } from '@/components/frame-review';
import { ResultScreen } from '@/components/result-screen';

const LABELS: Record<string, string> = {
  guardrail: 'Guardrail',
  world_builder: 'Story world',
  planner: 'Showrunner',
  writers_room: "Writers' room",
  human_review: 'Your script review',
  storyboard: 'Storyboard',
  keyframes: 'First frames',
  frame_review: 'Your frame review',
  video: 'Video',
  qc: 'Quality check',
  library: 'Clip saved',
  memory_writer: 'Memory',
};

function nodeStatus(node: string, events: RunEvent[]) {
  const last = [...events].reverse().find((e) => e.node === node && e.type !== 'info');
  if (!last) return 'idle';
  return { start: 'running', done: 'done', retry: 'retry', error: 'error', interrupt: 'waiting', status: 'done', info: 'running' }[last.type];
}

/** Step marker per state: the pipeline is a real sequence, so steps are numbered. */
const STEP: Record<string, { marker: string; text: string; label: string }> = {
  idle: { marker: 'border-line text-muted', text: 'text-muted', label: 'not started' },
  running: { marker: 'border-tally bg-tally text-panel animate-pulse', text: 'text-fg font-bold', label: 'working' },
  done: { marker: 'border-ok bg-ok text-panel', text: 'text-fg', label: 'done' },
  retry: { marker: 'border-caution text-caution animate-pulse', text: 'text-fg', label: 'retrying' },
  error: { marker: 'border-tally text-tally', text: 'text-tally font-bold', label: 'failed' },
  waiting: { marker: 'border-ink bg-ink text-panel', text: 'text-ink font-bold', label: 'waiting for you' },
};

export default function RunView() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);

  const refresh = useCallback(() => api<RunDetail>(`/runs/${id}`).then(setDetail), [id]);

  useEffect(() => {
    refresh();
    const source = new EventSource(`${API}/runs/${id}/events`);
    source.onmessage = (msg) => {
      const event = JSON.parse(msg.data) as RunEvent;
      setEvents((prev) => (prev.some((e) => e.id === event.id) ? prev : [...prev, event]));
      if (event.type !== 'start') refresh();
    };
    return () => source.close();
  }, [id, refresh]);

  if (!detail) return <p className="text-muted">Loading…</p>;
  const { run, state } = detail;

  const waitingFor = run.status === 'awaiting_approval' ? detail.next[0] : null;
  const vs = state.videoSettings;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight">{state.script?.title ?? 'New clip'}</h1>
          <p className="mt-2 text-muted">{run.idea}</p>
          {state.world && (
            <p className="mt-2 text-sm">
              Story:{' '}
              <Link href={`/knowledge?world=${state.world.id}`} className="font-bold text-ink hover:underline">
                {state.world.title}
              </Link>
              <span className="text-muted">, {state.world.style}. </span>
              <Link href={`/characters?world=${state.world.id}`} className="text-ink hover:underline">
                Characters
              </Link>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Badge>{run.status}</Badge>
          {vs && run.status !== 'awaiting_approval' && (
            <span className="text-muted">
              {vs.durationSec}&nbsp;s, {vs.resolution}, {vs.aspectRatio}
              {vs.audio ? ', with sound' : ''}
            </span>
          )}
          <span className="tabular-nums text-muted" title={`${run.tokens_in + run.tokens_out} tokens`}>
            {new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(Number(run.cost_usd))} spent
          </span>
          {run.status === 'failed' && (
            <Button variant="ghost" onClick={() => api(`/runs/${id}/retry`, { method: 'POST' })}>
              Resume from checkpoint
            </Button>
          )}
        </div>
      </header>

      {run.status === 'completed' && (state.shots?.length ?? 0) > 0 && (
        <ResultScreen
          runId={id}
          title={state.script?.title ?? 'Your clip'}
          poster={state.shots?.[0]?.frame?.url}
          model={vs?.model}
          costUsd={Number(run.cost_usd)}
          worldId={state.world?.id}
        />
      )}

      {run.error && (
        <p role="alert" className="rounded-md border border-tally/40 bg-panel p-4 text-sm text-tally">
          {run.error}
        </p>
      )}

      {waitingFor === 'human_review' && state.script && (
        <ApprovalPanel runId={id} script={state.script} issues={state.continuityIssues ?? []} onDone={refresh} />
      )}

      {waitingFor === 'frame_review' && state.shots && vs && (
        <FrameReviewPanel runId={id} shots={state.shots} videoSettings={vs} onDone={refresh} />
      )}

      {run.status === 'running' && run.current_node === 'video' && <VideoProgress events={events} />}

      <section aria-label="Pipeline">
        <h2 className="mb-3 text-base font-bold">How this clip is made</h2>
        <ol className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-6">
          {detail.nodes.map((n, i) => {
            const st = STEP[nodeStatus(n, events) ?? 'idle'];
            return (
              <li key={n} className="flex min-w-0 items-center gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums ${st.marker}`}
                >
                  {i + 1}
                </span>
                <span className={`truncate ${st.text}`}>
                  {LABELS[n] ?? n}
                  <span className="sr-only">: {st.label}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {state.plan && (
            <Card title="Plan">
              <p className="mb-2 text-sm">
                <span className="text-muted">Logline:</span> {state.plan.logline}
              </p>
              {state.plan.acts.map((a) => (
                <div key={a.act} className="mb-2 text-sm">
                  <div className="font-medium">
                    Act {a.act}: <span className="font-normal text-muted">{a.goal}</span>
                  </div>
                  <ul className="ml-4 list-disc text-muted">
                    {a.scenes.map((s) => (
                      <li key={s.sceneId}>
                        {s.location}: {s.beat}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </Card>
          )}

          {state.writersRoom && state.writersRoom.length > 0 && <WritersRoom turns={state.writersRoom} />}

          {state.script && !detail.next.includes('human_review') && (
            <Card
              title="Script"
              right={
                <span className="text-sm text-muted">
                  {state.rewrites ? `${state.rewrites} draft${state.rewrites > 1 ? 's' : ''}` : ''}
                  {state.autoApproved ? ', approved automatically' : ''}
                </span>
              }
            >
              <ScriptView script={state.script} />
            </Card>
          )}

          {state.shots && state.shots.length > 0 && (
            <Card title="Shots">
              <div className="grid gap-3 sm:grid-cols-2">
                {state.shots.map((s) => (
                  <div key={s.shotId} className="rounded-lg border border-line p-3 text-sm">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="min-w-0 truncate font-bold">
                        {s.shotId} <span className="font-normal text-muted">{s.camera}</span>
                      </span>
                      <Badge>{s.status}</Badge>
                    </div>
                    {s.path ? (
                      <video src={`${API}/media/runs/${id}/${s.path.split('/').pop()}`} muted controls playsInline preload="metadata" className="mb-2 w-full rounded-sm bg-screen" />
                    ) : (
                      s.frame?.url && <img src={`${API}${s.frame.url}`} alt={`${s.shotId} first frame`} loading="lazy" className="mb-2 w-full rounded-sm" />
                    )}
                    {s.dialogue && s.dialogue.length > 0 && (
                      <div className="mb-1 space-y-0.5 text-xs">
                        {s.dialogue.map((d, i) => (
                          <div key={i}>
                            <span className="font-medium">{d.character}:</span> “{d.line}”
                          </div>
                        ))}
                      </div>
                    )}
                    {s.sound && state.videoSettings?.audio && <div className="mb-1 text-xs text-muted">Sound: {s.sound}</div>}
                    {s.frame && (
                      <div className="mb-1 text-xs text-muted">
                        First frame version {s.frame.attempt}, {s.frame.status}
                        {s.frame.character && `, drawn with ${s.frame.character}'s Soul ID`}
                      </div>
                    )}
                    {s.qc && (
                      <div className="mb-1 text-xs tabular-nums text-muted">
                        Quality {s.qc.score}/10 (prompt {s.qc.promptAdherence}, characters {s.qc.characterConsistency}, technical{' '}
                        {s.qc.technicalQuality})
                      </div>
                    )}
                    {s.history.length > 0 && (
                      <div className="text-xs text-muted">
                        Attempts: {s.history.map((h) => (h.error ? `${h.attempt} failed` : `${h.attempt} scored ${h.score}`)).join(', ')}
                      </div>
                    )}
                    {s.qc?.issues.length ? <ul className="mt-1 list-disc pl-4 text-xs text-caution">{s.qc.issues.map((i) => <li key={i}>{i}</li>)}</ul> : null}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          {state.voiceSheet && Object.keys(state.voiceSheet).length > 0 && (
            <Card title="Voices">
              <dl className="space-y-2 text-sm">
                {Object.entries(state.voiceSheet).map(([name, voice]) => (
                  <div key={name}>
                    <dt className="font-medium">{name}</dt>
                    <dd className="text-muted">{voice}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
          {state.characterSheet && Object.keys(state.characterSheet).length > 0 && (
            <Card title="Character sheet">
              <dl className="space-y-2 text-sm">
                {Object.entries(state.characterSheet).map(([name, look]) => (
                  <div key={name}>
                    <dt className="font-medium">{name}</dt>
                    <dd className="text-muted">{look}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
          <Card title="Agent log">
            <ol className="max-h-[32rem] space-y-1.5 overflow-auto text-xs" aria-live="polite">
              {events.map((e) => (
                <li key={e.id} className={`break-words ${e.type === 'error' ? 'text-tally' : e.type === 'retry' ? 'text-caution' : 'text-muted'}`}>
                  <span className="font-bold text-fg">{LABELS[e.node] ?? e.node}</span> {e.message}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = {
  head_writer: 'Head writer',
  researcher: 'Researcher',
  screenwriter: 'Screenwriter',
  continuity: 'Continuity',
  dialogue_editor: 'Dialogue editor',
  producer: 'You',
  system: 'System',
};

/** Supervisor <-> sub-agent conversation. Click a turn to see what the agent actually returned. */
function WritersRoom({ turns }: { turns: NonNullable<RunDetail['state']['writersRoom']> }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Card title="Writers' room" right={<span className="text-sm text-muted">The head writer directs four specialist agents</span>}>
      <ol className="space-y-2 text-sm">
        {turns.map((t, i) => {
          const fromSupervisor = t.from === 'head_writer';
          return (
            <li key={i} className={`border-l-2 py-1 pl-3 ${fromSupervisor ? 'border-ink' : 'ml-6 border-line'}`}>
              <button
                className="w-full text-left"
                aria-expanded={t.payload != null ? open === i : undefined}
                onClick={() => setOpen(open === i ? null : i)}
              >
                <span className="text-xs font-bold">{ROLE_NAMES[t.from] ?? t.from}</span>
                <span className="text-xs text-muted"> to {ROLE_NAMES[t.to] ?? t.to}</span>
                <p className="mt-0.5">{t.message}</p>
              </button>
              {open === i && t.payload != null && (
                <pre className="mt-2 max-h-72 overflow-auto rounded-sm bg-bg p-2 text-xs whitespace-pre-wrap">
                  {typeof t.payload === 'string' ? t.payload : JSON.stringify(t.payload, null, 2)}
                </pre>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function ScriptView({ script }: { script: Script }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="italic text-muted">{script.logline}</p>
      {script.scenes.map((s) => (
        <div key={s.sceneId}>
          <h3 className="text-sm font-bold">{s.location}</h3>
          <p className="mt-1">{s.action}</p>
          {s.dialogue.map((d, i) => (
            <p key={i} className="ml-6 mt-1">
              <span className="font-semibold">{d.character}:</span> {d.line}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

function ApprovalPanel({ runId, script, issues, onDone }: { runId: string; script: Script; issues: { sceneId: string; problem: string }[]; onDone: () => void }) {
  const [feedback, setFeedback] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(JSON.stringify(script, null, 2));
  const [error, setError] = useState<string | null>(null);
  // null while the chosen combination is invalid or still being priced
  const [videoSettings, setVideoSettings] = useState<VideoSettings | null>(null);

  const send = async (body: object) => {
    try {
      await api(`/runs/${runId}/decision`, { method: 'POST', body: JSON.stringify(body) });
      onDone();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <Card tone="action" title="Review the script" right={<span className="text-sm text-muted">Nothing is paid for until you approve</span>}>
      {issues.length > 0 && (
        <div className="mb-4 rounded-sm border border-caution/40 bg-panel p-3 text-sm text-caution">
          <p className="font-bold">Continuity notes the writers could not resolve</p>
          <ul className="mt-1 list-disc pl-5">
            {issues.map((i) => (
              <li key={`${i.sceneId}-${i.problem}`}>{i.problem}</li>
            ))}
          </ul>
        </div>
      )}
      {editing ? (
        <label className="block">
          <span className="sr-only">Script as JSON</span>
          <textarea
            className="h-80 w-full rounded-sm border border-line bg-panel p-2 text-xs"
            spellCheck={false}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
      ) : (
        <div className="rounded-sm bg-panel p-4">
          <ScriptView script={script} />
        </div>
      )}
      <label className="mt-4 block text-sm">
        <span className="font-bold">Notes for the writers</span>
        <span className="text-muted"> (only needed to request changes)</span>
        <textarea
          name="feedback"
          autoComplete="off"
          className="mt-1 h-16 w-full rounded-sm border border-line bg-panel p-2"
          placeholder="e.g. Make the ending funnier…"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </label>
      <div className="mt-4">
        <VideoSettingsForm onChange={setVideoSettings} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!videoSettings} onClick={() => send({ approved: true, videoSettings })}>
          Approve & make the clip
        </Button>
        {editing ? (
          <Button
            variant="ghost"
            disabled={!videoSettings}
            onClick={() => {
              try {
                send({ approved: true, editedScript: JSON.parse(draft), videoSettings });
              } catch {
                setError('Edited script is not valid JSON');
              }
            }}
          >
            Approve with edits
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Edit script
          </Button>
        )}
        <Button variant="danger" disabled={!feedback.trim()} onClick={() => send({ approved: false, feedback })}>
          Request changes
        </Button>
        {error && (
          <span role="alert" className="text-sm text-tally">
            {error}
          </span>
        )}
      </div>
    </Card>
  );
}
