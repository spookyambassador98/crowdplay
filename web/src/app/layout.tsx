import type { Metadata, Viewport } from 'next';
import { Geist, Instrument_Serif, JetBrains_Mono, Unbounded } from 'next/font/google';
import { Nav } from '@/components/Nav';
import { Footer } from '@/components/Footer';
import { HideOnHome } from '@/components/HideOnHome';
import './globals.css';

const unbounded = Unbounded({ variable: '--font-unbounded', subsets: ['latin'], weight: ['500', '700', '900'] });
const instrument = Instrument_Serif({ variable: '--font-instrument', subsets: ['latin'], weight: '400', style: 'italic' });
const geist = Geist({ variable: '--font-geist', subsets: ['latin'] });
const jetbrains = JetBrains_Mono({ variable: '--font-jetbrains', subsets: ['latin'], weight: ['400', '600'] });

export const metadata: Metadata = {
  title: 'Crowdplay — live challenges for a million thumbs',
  description:
    'Unofficial concept: a realtime live-challenge platform with a live leaderboard, progression and a rewards shop. Built with Claude Code.',
};

export const viewport: Viewport = {
  themeColor: '#07070a',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${unbounded.variable} ${instrument.variable} ${geist.variable} ${jetbrains.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <HideOnHome>
          <Nav />
        </HideOnHome>
        <main className="flex-1">{children}</main>
        <HideOnHome>
          <Footer />
        </HideOnHome>
        <div className="cp-grain" aria-hidden />
      </body>
    </html>
  );
}
