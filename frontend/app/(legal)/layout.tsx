import Link from 'next/link';
import { Logo } from '@/components/ui';

/** Plain reading layout for the legal pages: the landing's logo and a single text column. */
export default function LegalLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="mx-auto flex max-w-[760px] items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={26} />
          <span className="font-display text-xl font-extrabold tracking-[-0.04em]">imastudio</span>
        </Link>
        <nav aria-label="Legal" className="flex gap-5 text-sm">
          <Link href="/privacy" className="text-soft hover:text-accent">
            Privacy
          </Link>
          <Link href="/terms" className="text-soft hover:text-accent">
            Terms
          </Link>
        </nav>
      </header>
      <main className="legal mx-auto max-w-[760px] px-6 pt-8 pb-24">{children}</main>
    </div>
  );
}
