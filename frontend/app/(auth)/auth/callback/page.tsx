import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Callback } from './callback';

export const metadata: Metadata = { title: 'Signing in · imastudio' };

export default function CallbackPage() {
  return (
    <Suspense>
      <Callback />
    </Suspense>
  );
}
