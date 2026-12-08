import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Bricolage_Grotesque, Public_Sans } from 'next/font/google';
import './globals.css';

// Display face for titles; a highly legible face for everything you read and click.
const heading = Bricolage_Grotesque({ variable: '--font-heading', subsets: ['latin'], weight: ['500', '700'] });
const body = Public_Sans({ variable: '--font-body', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'StoryForge',
  description: 'Turn an idea into an AI-generated video clip, with your review at every paid step.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eceee8' },
    { media: '(prefers-color-scheme: dark)', color: '#15171b' },
  ],
};

const NAV = [
  { href: '/', label: 'Studio' },
  { href: '/clips', label: 'Clips' },
  { href: '/characters', label: 'Characters' },
  { href: '/knowledge', label: 'Knowledge' },
  { href: '/evals', label: 'Evals' },
  { href: '/insights', label: 'Insights' },
];

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-10 focus:bg-panel focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="border-b border-line bg-panel">
          <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-baseline gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="mr-4 font-display text-lg font-bold tracking-tight">
              StoryForge
            </Link>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="text-sm text-muted transition-colors hover:text-fg">
                {n.label}
              </Link>
            ))}
          </nav>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
