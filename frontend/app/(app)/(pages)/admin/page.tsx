'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, type AccessRequest } from '@/lib/api';
import { ago } from '@/lib/format';
import { useMe } from '@/components/auth';
import { Button, Chip, ErrorCard, PageTitle, Skeleton } from '@/components/ui';

const STATUS = {
  pending: { label: 'Waiting', tone: 'review' },
  approved: { label: 'Invited', tone: 'ok' },
  declined: { label: 'Declined', tone: 'queued' },
} as const;

/** Access requests from the landing page: approving one emails the person an invite. */
export default function AdminPage() {
  const { me, reload: reloadMe } = useMe();
  const [rows, setRows] = useState<AccessRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(() => {
    api<AccessRequest[]>('/admin/access-requests')
      .then((r) => {
        setRows(r);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const decide = async (r: AccessRequest, action: 'approve' | 'decline') => {
    setBusy(r.id);
    setNotice(null);
    try {
      const res = await api<{ invited?: boolean }>(`/admin/access-requests/${r.id}/${action}`, { method: 'POST' });
      setNotice({
        text:
          action === 'decline'
            ? `Declined ${r.email}.`
            : res.invited
              ? `Invite sent to ${r.email}.`
              : `${r.email} already has an account, so they can sign in now.`,
      });
      load();
      reloadMe();
    } catch (err) {
      setNotice({ text: `Couldn't ${action} ${r.email}: ${(err as Error).message.replace(/^\d+ /, '')}`, bad: true });
    } finally {
      setBusy(null);
    }
  };

  if (!me.admin) {
    return <ErrorCard title="Admins only">This page is for the studio&apos;s admin.</ErrorCard>;
  }

  const pending = rows?.filter((r) => r.status === 'pending').length ?? 0;
  return (
    <>
      <PageTitle sub="People who asked for access on the landing page. Approving sends them an invite email.">Admin</PageTitle>
      {notice && (
        <div role="status" className={`rounded-xl px-4 py-3 text-sm ${notice.bad ? 'bg-tally-wash text-[#ffc2cd]' : 'bg-ok-wash text-ok'}`}>
          {notice.text}
        </div>
      )}
      {failed && (
        <ErrorCard title="Couldn't load access requests" action={<Button variant="light" onClick={load} className="self-start">Try again</Button>}>
          Check that the API is running.
        </ErrorCard>
      )}
      {!rows && !failed && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[92px] rounded-[18px]" />
          ))}
        </div>
      )}
      {rows && (
        <section aria-labelledby="req-h" className="flex flex-col gap-3">
          <h2 id="req-h" className="text-lg font-semibold">
            Access requests <span className="text-muted">· {pending} waiting</span>
          </h2>
          {rows.length === 0 && (
            <p className="rounded-[18px] border border-dashed border-line px-5 py-8 text-center text-soft">
              No requests yet. They appear here when someone fills in the form on the landing page.
            </p>
          )}
          {rows.map((r) => (
            <article key={r.id} className="flex flex-wrap items-start gap-4 rounded-[18px] border border-line bg-panel px-5 py-4">
              <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <strong className="break-all">{r.email}</strong>
                  {r.name && <span className="text-soft">{r.name}</span>}
                  <Chip tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Chip>
                </div>
                {r.what && <p className="leading-relaxed whitespace-pre-line text-soft">{r.what}</p>}
                <span className="text-[13px] text-muted">{ago(r.decided_at ?? r.created_at)}</span>
              </div>
              {r.status === 'pending' && (
                <div className="flex gap-2">
                  <Button variant="ghost" disabled={busy === r.id} onClick={() => void decide(r, 'decline')}>
                    Decline
                  </Button>
                  <Button disabled={busy === r.id} onClick={() => void decide(r, 'approve')}>
                    {busy === r.id ? 'Sending…' : 'Approve & invite'}
                  </Button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
