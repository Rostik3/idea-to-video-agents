import type { ReactNode } from 'react';

/**
 * A section of a page. `sheet` is the default surface; `action` (blueline) marks something waiting for your decision,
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
  <section
    className={
      tone === 'action'
        ? 'rounded-md border border-ink/30 border-l-4 border-l-ink bg-blueline p-5'
        : 'rounded-md border border-line bg-panel p-5'
    }
  >
    {(title || right) && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {right}
      </div>
    )}
    {children}
  </section>
);

/** Status words people understand, instead of internal state names. */
const STATUS: Record<string, { label: string; color: string }> = {
  running: { label: 'Working', color: 'bg-tally animate-pulse' },
  awaiting_approval: { label: 'Waiting for you', color: 'bg-ink' },
  completed: { label: 'Done', color: 'bg-ok' },
  approved: { label: 'Approved', color: 'bg-ok' },
  failed: { label: 'Failed', color: 'bg-tally' },
  rejected: { label: 'Rejected', color: 'bg-tally' },
  regenerate: { label: 'Regenerating', color: 'bg-caution' },
  needs_review: { label: 'Needs review', color: 'bg-caution' },
  ready: { label: 'Ready', color: 'bg-ok' },
  training: { label: 'Training', color: 'bg-tally animate-pulse' },
  generating: { label: 'Generating', color: 'bg-tally animate-pulse' },
  pending: { label: 'Pending', color: 'bg-muted' },
  generated: { label: 'Generated', color: 'bg-ink' },
};

/** A status as a coloured dot and a word; anything unknown is shown as-is. */
export const Badge = ({ children, tone }: { children: ReactNode; tone?: string }) => {
  const status = STATUS[tone ?? String(children)];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-panel px-2 py-0.5 text-xs whitespace-nowrap">
      {status && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.color}`} />}
      {status && typeof children === 'string' && STATUS[children] ? status.label : children}
    </span>
  );
};

export const Button = ({
  children,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) => {
  const styles = {
    primary: 'bg-ink text-panel hover:bg-ink/85',
    ghost: 'border border-line bg-panel hover:border-fg/40',
    danger: 'border border-tally/50 text-tally hover:bg-tally/10',
  }[variant];
  return (
    <button
      {...props}
      className={`rounded-md px-3.5 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${props.className ?? ''}`}
    >
      {children}
    </button>
  );
};
