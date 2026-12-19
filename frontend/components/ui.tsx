import type { ReactNode } from 'react';

/**
 * A section of a page. `sheet` is the default surface; `action` (lime wash) marks something waiting for your decision,
 * so it reads differently from everything that is just information.
 */
export const Card = ({
  title,
  children,
  right,
  tone = 'sheet',
}: {
  title?: ReactNode;
  children: ReactNode;
  right?: ReactNode;
  tone?: 'sheet' | 'action';
}) => (
  <section className={`rounded-[18px] border p-5 ${tone === 'action' ? 'border-lime-line bg-lime-wash' : 'border-line bg-panel'}`}>
    {(title || right) && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {right}
      </div>
    )}
    {children}
  </section>
);

/** Status chips: the same five looks everywhere (queued, running, approved, needs review, failed). */
const TONES = {
  queued: 'bg-raised text-soft',
  running: 'bg-accent text-on-accent',
  ok: 'bg-ok-wash text-ok',
  review: 'bg-caution-wash text-caution',
  bad: 'bg-tally-wash text-tally-soft',
} as const;
export type Tone = keyof typeof TONES;

/** Status words people understand, instead of internal state names. */
const STATUS: Record<string, { label: string; tone: Tone }> = {
  running: { label: 'Running', tone: 'running' },
  awaiting_approval: { label: 'Needs review', tone: 'review' },
  completed: { label: 'Done', tone: 'ok' },
  approved: { label: 'Approved', tone: 'ok' },
  failed: { label: 'Failed', tone: 'bad' },
  rejected: { label: 'Not accepted', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'queued' },
  regenerate: { label: 'Regenerating', tone: 'running' },
  needs_review: { label: 'Needs review', tone: 'review' },
  ready: { label: 'Ready', tone: 'ok' },
  training: { label: 'Training', tone: 'running' },
  generating: { label: 'Generating', tone: 'running' },
  pending: { label: 'Queued', tone: 'queued' },
  generated: { label: 'Checking quality', tone: 'running' },
};

export const Chip = ({ tone, children, dot }: { tone: Tone; children: ReactNode; dot?: boolean }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}>
    {dot && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
    {children}
  </span>
);

/** A status as a chip; anything unknown is shown as-is. */
export const Badge = ({ children, tone }: { children: ReactNode; tone?: string }) => {
  const status = STATUS[tone ?? String(children)];
  if (!status) return <Chip tone="queued">{children}</Chip>;
  return (
    <Chip tone={status.tone} dot={status.tone === 'running'}>
      {typeof children === 'string' && STATUS[children] ? status.label : children}
    </Chip>
  );
};

export const Button = ({
  children,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'light' }) => {
  const styles = {
    primary: 'bg-accent text-on-accent font-bold hover:brightness-110',
    light: 'bg-fg text-on-accent font-bold hover:bg-soft',
    ghost: 'bg-raised text-fg font-semibold hover:bg-line',
    danger: 'border border-tally/50 text-tally-soft font-semibold hover:bg-tally-wash',
  }[variant];
  return (
    <button
      type="button"
      {...props}
      className={`rounded-xl px-4 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${props.className ?? ''}`}
    >
      {children}
    </button>
  );
};

/** Page heading in the display face. */
export const PageTitle = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <h1 className="font-display text-[44px] leading-none font-extrabold tracking-[-0.04em]">{children}</h1>
    {sub && <p className="text-base text-soft">{sub}</p>}
  </div>
);

/** The imastudio mark: a lime tile with a play frame. */
export const Logo = ({ size = 28 }: { size?: number }) => (
  <span aria-hidden="true" className="grid shrink-0 place-items-center bg-accent" style={{ width: size, height: size, borderRadius: size * 0.29 }}>
    <svg width={size * 0.54} height={size * 0.54} viewBox="0 0 24 24">
      <rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="#0A0B0C" strokeWidth="2.7" />
      <path d="M10 9.2v5.6l4.8-2.8z" fill="#0A0B0C" />
    </svg>
  </span>
);

export const Arrow = ({ size = 13 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export const Check = ({ size = 14, stroke = 3 }: { size?: number; stroke?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

/** Loading placeholder block. */
export const Skeleton = ({ className = '' }: { className?: string }) => <div aria-hidden="true" className={`sk rounded-[18px] bg-panel ${className}`} />;

/** Error card with a retry action. */
export const ErrorCard = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div role="alert" className="flex max-w-[640px] flex-col gap-2.5 rounded-[20px] border border-tally-line bg-panel p-6">
    <strong className="text-[17px]">{title}</strong>
    <span className="leading-normal text-soft">{children}</span>
    {action}
  </div>
);

export const money = (usd: number | null | undefined, digits = 2) =>
  usd == null || Number.isNaN(usd) ? '—' : `$${usd.toFixed(digits)}`;
