import Link from 'next/link';
import { Logo } from '@/components/ui';

/** Sign-in screens: the logo and one centred card. */
export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-fg">
      <header className="px-7 py-5">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Logo size={28} />
          <span className="font-display text-[21px] font-extrabold tracking-[-0.04em]">imastudio</span>
        </Link>
      </header>
      <main className="grid flex-1 place-items-center px-5 pb-24">
        <div className="w-full max-w-[440px] rounded-[24px] border border-line bg-panel p-8 max-[480px]:p-6">{children}</div>
      </main>
    </div>
  );
}
