import { Suspense } from 'react';
import { AppHeader } from '@/components/app-header';

/** Every page of the working app (everything except the landing page) shares the app header. */
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="min-h-screen">
      {/* The header reads the current path, which only exists at request time. */}
      <Suspense fallback={<div className="h-[59px] border-b border-raised" />}>
        <AppHeader />
      </Suspense>
      <div id="main">{children}</div>
    </div>
  );
}
