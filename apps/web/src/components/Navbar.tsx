'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Gamepad2,
  KeyRound,
  Menu,
  Plus,
  RefreshCw,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

export function Navbar() {
  const pathname = usePathname();
  const identity = usePlayverseStore((s) => s.identity);
  const connectionState = usePlayverseStore((s) => s.connectionState);
  const reconnectAttempt = usePlayverseStore((s) => s.reconnectAttempt);
  const pingMs = usePlayverseStore((s) => s.pingMs);
  const audio = usePlayverseStore((s) => s.audio);
  const updateAudio = usePlayverseStore((s) => s.updateAudio);
  const setJoinModalOpen = usePlayverseStore((s) => s.setJoinModalOpen);
  const setCreateModalOpen = usePlayverseStore((s) => s.setCreateModalOpen);

  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    void realtimeClient.bootstrap();
    const unlock = () => soundEngine.ensureUnlocked();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const navLinks = [
    { href: '/', label: 'Home' },
    { href: '/games', label: 'Library' },
    { href: '/leaderboards', label: 'Leaderboards', icon: Trophy },
    { href: '/social', label: 'Friends', icon: Users },
    { href: '/admin', label: 'System Ops', icon: Activity },
  ];

  return (
    <>
      {/* Reconnection / Offline Recovery Banner */}
      {(connectionState === 'reconnecting' || connectionState === 'offline') && (
        <div
          role="alert"
          className="animate-slide-down bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-amber-500/20 border-b border-amber-400/40 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-3"
        >
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0 animate-pulse" />
          {connectionState === 'reconnecting' ? (
            <span>
              Connection interrupted — reconnecting to PLAYVERSE game server (attempt{' '}
              {reconnectAttempt}/8)...
            </span>
          ) : (
            <>
              <span>Disconnected from game server after multiple attempts.</span>
              <button
                type="button"
                onClick={() => realtimeClient.manualReconnect()}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 text-cosmos-950 font-bold hover:bg-amber-300 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reconnect Now
              </button>
            </>
          )}
        </div>
      )}

      <header className="sticky top-0 z-40 glass-strong">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Logo */}
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 via-violet-500 to-cyan-500 flex items-center justify-center shadow-neon-violet animate-glow-pulse">
                <Gamepad2 className="w-5 h-5 text-white drop-shadow-lg" />
              </div>
              <div className="leading-none">
                <span className="text-lg font-black tracking-wider bg-gradient-to-r from-white via-cyan-200 to-violet-300 bg-clip-text text-transparent text-glow-white">
                  PLAYVERSE
                </span>
                <span className="hidden sm:block text-[10px] tracking-[0.25em] uppercase text-cyan-400/90 font-semibold">
                  Multiplayer Universe
                </span>
              </div>
            </Link>

            <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1">
              {navLinks.map((item) => {
                const active =
                  item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      active
                        ? 'bg-violet-600/25 text-white border border-violet-500/40 shadow-neon-violet/30'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Actions Right */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="nav-join-code-btn"
              onClick={() => {
                soundEngine.play('click');
                setJoinModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-cosmos-800/80 hover:bg-cosmos-700 text-cyan-300 border border-cyan-500/25 hover:border-cyan-400/50 transition-all hover:shadow-neon-cyan/20"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Join with Code</span>
              <span className="sm:hidden">Code</span>
            </button>

            <button
              type="button"
              data-testid="nav-create-room-btn"
              onClick={() => {
                soundEngine.play('click');
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-violet-500 hover:from-violet-500 hover:to-violet-400 text-white shadow-neon-violet transition-all hover:shadow-glow-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Create Room</span>
              <span className="sm:hidden">Room</span>
            </button>

            {/* Audio Mixer */}
            <div className="relative">
              <button
                type="button"
                aria-label="Audio settings"
                onClick={() => setAudioMenuOpen((o) => !o)}
                className="p-2 rounded-xl bg-cosmos-800/80 hover:bg-cosmos-700 border border-white/8 text-slate-300 hover:text-white transition-all"
              >
                {audio.muted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-cyan-300" />
                )}
              </button>

              {audioMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl glass-strong shadow-glow-lg p-5 space-y-4 z-50 animate-slide-down">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Audio Mixer
                    </span>
                    <button
                      type="button"
                      onClick={() => updateAudio({ muted: !audio.muted })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                        audio.muted
                          ? 'bg-rose-500/25 text-rose-300 hover:bg-rose-500/35'
                          : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                      }`}
                    >
                      {audio.muted ? 'Muted' : 'Active'}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                      <span>Master Volume</span>
                      <span className="font-mono text-violet-300">{Math.round(audio.master * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audio.master * 100)}
                      onChange={(e) => updateAudio({ master: Number(e.target.value) / 100 })}
                      className="w-full accent-violet-500 h-1.5"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                      <span>Sound Effects</span>
                      <span className="font-mono text-cyan-300">{Math.round(audio.sfx * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audio.sfx * 100)}
                      onChange={(e) => updateAudio({ sfx: Number(e.target.value) / 100 })}
                      className="w-full accent-cyan-400 h-1.5"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                      <span>Synth Ambience</span>
                      <span className="font-mono text-pink-300">{Math.round(audio.music * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audio.music * 100)}
                      onChange={(e) => updateAudio({ music: Number(e.target.value) / 100 })}
                      className="w-full accent-pink-500 h-1.5"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Live Connection Status */}
            <div
              title={`Realtime WebSocket: ${connectionState} (${pingMs}ms)`}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-cosmos-900/80 border border-white/8 text-[11px] font-mono"
            >
              <Wifi
                className={`w-3.5 h-3.5 ${
                  connectionState === 'connected'
                    ? 'text-emerald-400'
                    : connectionState === 'offline'
                      ? 'text-rose-400'
                      : 'text-amber-400 animate-pulse'
                }`}
              />
              <span className="text-slate-300">
                {connectionState === 'connected' ? `${pingMs}ms` : connectionState}
              </span>
            </div>

            {/* Player Profile Link */}
            <Link
              href="/profile"
              className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl bg-cosmos-800/80 hover:bg-cosmos-700 border border-white/8 text-xs font-semibold text-white transition-all group"
            >
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-[11px] shadow-md ring-2 ring-white/10 group-hover:ring-violet-500/40 transition-all"
                style={{ backgroundColor: identity?.avatarColor || '#8b5cf6' }}
              >
                {identity ? identity.displayName.slice(0, 1).toUpperCase() : <User className="w-3.5 h-3.5" />}
              </span>
              <span className="hidden sm:inline max-w-[96px] truncate">
                {identity?.displayName || 'Guest'}
              </span>
            </Link>

            {/* Mobile Hamburger */}
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="lg:hidden p-2 rounded-xl bg-cosmos-800 border border-white/10 text-slate-200 hover:bg-cosmos-700 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav className="lg:hidden px-4 pb-4 pt-2 border-t border-white/8 bg-cosmos-950/95 backdrop-blur-xl flex flex-col gap-1.5 animate-slide-down">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-200 hover:bg-violet-600/15 hover:text-white transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
    </>
  );
}
