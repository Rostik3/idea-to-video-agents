import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

// Chunky display face for headlines and numbers people should notice; Geist for everything you read and click.
const display = Bricolage_Grotesque({ variable: '--font-bricolage', subsets: ['latin'], weight: ['700', '800'] });
const body = Geist({ variable: '--font-geist', subsets: ['latin'] });
const mono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], weight: ['400', '500'] });

export const metadata: Metadata = {
  // Absolute base for share previews (Open Graph images and links).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ima-labs.com'),
  title: 'imastudio',
  description: 'Turn a few sentences into a finished clip. Your world keeps its canon, and you approve every paid step.',
};

export const viewport: Viewport = {
  themeColor: '#0a0b0c',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans text-sm">{children}</body>
    </html>
  );
}
