import type { Metadata } from 'next';
import React from 'react';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { JoinCodeModal } from '@/components/JoinCodeModal';
import { CreateRoomModal } from '@/components/CreateRoomModal';
import { ToastViewport } from '@/components/ToastViewport';

export const metadata: Metadata = {
  title: 'PLAYVERSE — One Gaming Universe. Hundreds of Challenges. All Your Friends.',
  description:
    'Authoritative real-time multiplayer gaming universe in your browser. Create rooms, share 6-character codes, and compete across 2D, 3D, Board, Shooter, Racing, Word, and Original Chaos games.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-cosmos-950 text-white antialiased flex flex-col min-h-screen">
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
