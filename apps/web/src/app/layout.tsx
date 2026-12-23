import type { Metadata } from 'next';
import React from 'react';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { JoinCodeModal } from '@/components/JoinCodeModal';
import { CreateRoomModal } from '@/components/CreateRoomModal';
import { ToastViewport } from '@/components/ToastViewport';

const SITE_URL = 'https://playverse-production.up.railway.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'PLAYVERSE — One Gaming Universe. Hundreds of Challenges. All Your Friends.',
  description:
    'Authoritative real-time multiplayer gaming universe in your browser. Create rooms, share 6-character codes, and compete across 10 playable 2D, 3D, Board, Shooter, Racing, Word, and Chaos games.',
  applicationName: 'PLAYVERSE',
  authors: [{ name: 'Teja Priyan', url: 'https://github.com/TejaPriyan' }],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'PLAYVERSE',
    title: 'PLAYVERSE — Real-Time Browser Multiplayer Gaming Universe',
    description:
      'Create private rooms or quick-match across 10 live 2D/3D browser multiplayer games with 6-character codes, Elo leaderboards, and practice bots.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PLAYVERSE — Real-Time Browser Multiplayer Gaming Universe',
    description:
      'Play 10 real-time server-authoritative 2D/3D browser multiplayer games with friends using 6-character room codes.',
  },
  robots: { index: true, follow: true },
};

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'PLAYVERSE',
  description:
    'Real-time server-authoritative multiplayer browser gaming platform featuring 10 playable 2D and 3D games, 6-character WebSocket rooms, Elo leaderboards, practice bots, and SQLite WAL persistence.',
  url: `${SITE_URL}/`,
  applicationCategory: 'GameApplication',
  operatingSystem: 'Any',
  author: {
    '@type': 'Person',
    name: 'Teja Priyan',
    url: 'https://github.com/TejaPriyan',
  },
  codeRepository: 'https://github.com/TejaPriyan/PLAYVERSE',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-cosmos-950 text-white antialiased flex flex-col min-h-screen">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
        <Navbar />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-white/10 bg-cosmos-950/90 py-6 mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              <strong className="text-white">PLAYVERSE</strong> • Authoritative Real-Time Browser Gaming Universe
            </div>
            <div className="flex items-center gap-4">
              <span>2D & 3D WebGL</span>
              <span>•</span>
              <span>6-Char Instant Room Codes</span>
              <span>•</span>
              <span>Desktop & Mobile Ready</span>
            </div>
          </div>
        </footer>
        <JoinCodeModal />
        <CreateRoomModal />
        <ToastViewport />
      </body>
    </html>
  );
}
