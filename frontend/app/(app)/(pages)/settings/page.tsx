'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { API, api } from '@/lib/api';
import { ago } from '@/lib/format';
import { signOut, useMe } from '@/components/auth';
import { CopyButton } from '@/components/landing/client';
import { Button, ErrorCard, PageTitle, Skeleton } from '@/components/ui';

interface Token {
  id: string;
  name: string;
  last4: string;
  created_at: string;
  last_used_at: string | null;
}

const errorText = (err: unknown, fallback: string) => (err as Error).message.match(/"message":"([^"]+)"/)?.[1] ?? fallback;

const section = 'flex flex-col gap-4 rounded-[20px] border border-line bg-panel p-6';
const h2 = 'font-display text-[22px] font-bold tracking-[-0.02em]';

/** Account, whether Insights may approve scripts, and MCP access tokens. */
export default function SettingsPage() {
  const { me } = useMe();
  return (
    <>
      <PageTitle sub="Your account, script approval and access for AI clients.">Settings</PageTitle>
      <div className="flex max-w-[860px] flex-col gap-5">
        <section aria-labelledby="account-h" className={section}>
          <h2 id="account-h" className={h2}>
            Account
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">Signed in as</span>
              <strong className="break-all">{me.email}</strong>
            </div>
            <Button variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </section>
        <AutoApprove />
        <Tokens />
      </div>
    </>
  );
}

function AutoApprove() {
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ autoApprove: boolean }>('/settings')
      .then((s) => setOn(s.autoApprove))
      .catch(() => setError("Couldn't load this setting."));
  }, []);

  const toggle = async () => {
    if (on == null) return;
    setSaving(true);
    setError(null);
    try {
      setOn((await api<{ autoApprove: boolean }>('/settings', { method: 'PUT', body: JSON.stringify({ autoApprove: !on }) })).autoApprove);
    } catch (err) {
      setError(errorText(err, "Couldn't save. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="approve-h" className={section}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-[600px] flex-col gap-1.5">
          <h2 id="approve-h" className={h2}>
            Let Insights approve scripts
          </h2>
          <p className="leading-relaxed text-soft">
            When you&apos;ve approved scripts of one kind unchanged often enough, new scripts of that kind skip script review. You still review the
            first frames before any video is paid for, and you can pause an auto-approved run to read its script.{' '}
            <Link href="/insights" className="font-semibold text-fg underline">
              See which kinds qualify
            </Link>
          </p>
        </div>
        {on == null && !error ? (
          <Skeleton className="h-8 w-14 rounded-full" />
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={!!on}
            aria-labelledby="approve-h"
            disabled={saving || on == null}
            onClick={() => void toggle()}
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-accent' : 'bg-raised'}`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 h-6 w-6 rounded-full transition-[left] ${on ? 'left-7 bg-on-accent' : 'left-1 bg-soft'}`}
            />
          </button>
        )}
      </div>
      {on === false && <p className="text-sm text-muted">Off: every script waits for you.</p>}
      {error && (
        <p role="alert" className="text-sm text-tally-soft">
          {error}
        </p>
      )}
    </section>
  );
}

function Tokens() {
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Token[]>('/tokens')
      .then((t) => {
        setTokens(t);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const t = await api<Token & { token: string }>('/tokens', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setCreated(t.token);
      setName('');
      load();
    } catch (err) {
      setError(errorText(err, "Couldn't create the token. Try again."));
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (t: Token) => {
    setError(null);
    try {
      await api(`/tokens/${t.id}`, { method: 'DELETE' });
      setRevoking(null);
      load();
    } catch (err) {
      setError(errorText(err, `Couldn't revoke "${t.name}". Try again.`));
    }
  };

  const config = (token: string) => `{
  "mcpServers": {
    "imastudio": {
      "type": "http",
      "url": "${API}/mcp",
      "headers": { "Authorization": "Bearer ${token}" }
    }
  }
}`;

  return (
    <section aria-labelledby="tokens-h" className={section}>
      <div className="flex flex-col gap-1.5">
        <h2 id="tokens-h" className={h2}>
          MCP access tokens
        </h2>
        <p className="leading-relaxed text-soft">
          Let Claude Code, Claude Desktop or your own agents start episodes and search canon for you. A token works only with the MCP server and sees
          only your stories. Create one per app, and revoke it when you stop using that app.
        </p>
      </div>

      {created && (
        <div role="status" className="flex flex-col gap-3 rounded-2xl border border-lime-line bg-lime-wash p-4">
          <strong>Copy your token now. You won&apos;t see it again.</strong>
          <div className="flex items-center gap-2 rounded-xl bg-bg px-3 py-2.5 font-mono text-[13px]">
            <span className="min-w-0 flex-1 break-all">{created}</span>
            <CopyButton text={created} />
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-screen font-mono text-[13px] leading-[1.7]">
            <div className="flex items-center justify-between border-b border-raised px-3.5 py-2 text-xs text-muted">
              <span>.mcp.json (Claude Code)</span>
              <CopyButton text={config(created)} />
            </div>
            <pre className="overflow-x-auto px-3.5 py-3 text-[#d4dad0]">{config(created)}</pre>
          </div>
          <span className="text-sm text-[#d4dad0]">
            Or run: <code className="font-mono text-[13px]">claude mcp add --transport http imastudio {API}/mcp --header &quot;Authorization: Bearer {created}&quot;</code>
          </span>
          <button type="button" onClick={() => setCreated(null)} className="self-start text-sm font-semibold text-accent hover:underline">
            Done, I&apos;ve copied it
          </button>
        </div>
      )}

      <form onSubmit={create} className="flex flex-wrap items-end gap-2.5">
        <div className="flex flex-[1_1_260px] flex-col gap-1.5">
          <label htmlFor="token-name" className="text-sm font-semibold">
            New token
          </label>
          <input
            id="token-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="e.g. Claude Code on my laptop"
            className="rounded-xl border border-line bg-bg px-3.5 py-2.5 text-base text-fg"
          />
        </div>
        <Button type="submit" disabled={creating || !name.trim()} className="py-3">
          {creating ? 'Creating…' : 'Create token'}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-tally-soft">
          {error}
        </p>
      )}
      {failed && (
        <ErrorCard title="Couldn't load your tokens" action={<Button variant="light" onClick={load} className="self-start">Try again</Button>}>
          Check that the API is running.
        </ErrorCard>
      )}
      {!tokens && !failed && <Skeleton className="h-16 rounded-xl" />}
      {tokens && tokens.length === 0 && <p className="text-sm text-muted">No tokens yet.</p>}
      {tokens && tokens.length > 0 && (
        <ul className="flex flex-col divide-y divide-raised rounded-xl border border-line">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <strong className="truncate">{t.name}</strong>
                <span className="text-[13px] text-muted">
                  <span className="font-mono">ima_…{t.last4}</span> · created {ago(t.created_at).toLowerCase()} ·{' '}
                  {t.last_used_at ? `last used ${ago(t.last_used_at).toLowerCase()}` : 'never used'}
                </span>
              </div>
              {revoking === t.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-[13px] text-soft">Apps using it stop working.</span>
                  <Button variant="ghost" onClick={() => setRevoking(null)} className="px-3 py-2">
                    Keep
                  </Button>
                  <Button variant="danger" onClick={() => void revoke(t)} className="px-3 py-2">
                    Revoke
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" onClick={() => setRevoking(t.id)} className="px-3 py-2">
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
