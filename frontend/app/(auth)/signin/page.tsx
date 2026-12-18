import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInForm } from './form';

export const metadata: Metadata = { title: 'Sign in · imastudio' };

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
