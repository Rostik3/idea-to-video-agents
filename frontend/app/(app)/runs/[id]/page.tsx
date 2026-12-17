import { Suspense } from 'react';
import RunView from '@/components/run/run-view';

export default function RunPage() {
  return (
    <Suspense fallback={<p className="px-7 py-6 text-muted">Loading…</p>}>
      <RunView />
    </Suspense>
  );
}
