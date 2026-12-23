'use client';

import React, { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import type { RoomPlayer } from '@playverse/shared-types';
import { soundEngine } from '@/lib/audio';
import { realtimeClient } from '@/lib/ws-client';

interface TapRacerState {
  playerId: string;
  taps: number;
  progressPct: number;
  finishedAtMs: number | null;
  peakTps: number;
  macroWarningUntilTs: number;
}

interface TapRacePublicState {
  phase: 'countdown' | 'racing' | 'finished';
  targetTaps: number;
  countdownEndsTs: number;
  raceEndsTs: number;
  racers: Record<string, TapRacerState>;
  winnerPlayerId: string | null;
  finished: boolean;
}

export default function TapRaceClient({
  state,
  myPlayerId,
  players,
}: {
  state: TapRacePublicState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.repeat) return; // Block keyboard auto-repeat from spamming synthetic cadence!
      if ((e.key === ' ' || e.key === 'Enter') && state?.phase === 'racing') {
        e.preventDefault();
        soundEngine.play('click');
        realtimeClient.sendGameAction('tap-race', 'tap');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state?.phase]);

  if (!state) return <div className="p-8 text-center text-slate-400">Warming up Dragstrip...</div>;

  const myRacer = state.racers[myPlayerId];
  const countdownSec = Math.max(0, Math.ceil((state.countdownEndsTs - now) / 1000));
  const raceSecLeft = Math.max(0, Math.ceil((state.raceEndsTs - now) / 1000));
  const macroCooldown = myRacer ? now < myRacer.macroWarningUntilTs : false;

  const handleTap = () => {
    if (state.phase !== 'racing') return;
    soundEngine.play('click');
    realtimeClient.sendGameAction('tap-race', 'tap');
  };

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-5 py-4 px-3 select-none">
      {/* Race Header */}
      <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-cosmos-900 border border-white/10">
        <div>
          <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
            Target: {state.targetTaps} Taps
          </div>
          <div className="text-base font-black text-white">
            {state.phase === 'countdown'
              ? `Starting in ${countdownSec}...`
              : state.phase === 'racing'
                ? 'TAP AS FAST AS YOU CAN!'
                : 'Finish Line Crossed!'}
          </div>
        </div>
        {state.phase === 'racing' && (
          <div className="px-3 py-1.5 rounded-xl bg-cosmos-950 border border-white/10 font-mono text-sm font-bold text-cyan-300">
            {raceSecLeft}s
          </div>
        )}
      </div>

      {/* Live Dragstrip Lanes */}
      <div className="rounded-2xl bg-cosmos-900/95 border border-white/10 p-4 space-y-3">
        {players.map((p) => {
          const r = state.racers[p.id];
          const pct = r?.progressPct ?? 0;
          return (
            <div key={p.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">
                  {p.displayName} {p.id === myPlayerId ? '(You)' : ''}
                </span>
                <span className="font-mono text-cyan-300">
                  {r?.taps ?? 0}/{state.targetTaps} • {r?.peakTps ?? 0} TPS
                </span>
              </div>
              <div className="h-4 rounded-full bg-cosmos-950 border border-white/10 overflow-hidden relative">
                <div
                  style={{
                    width: `${pct}%`,
                    backgroundColor: p.avatarColor || '#06b6d4',
                  }}
                  className="h-full transition-all duration-100 rounded-full"
                />
              </div>
            </div>
          );
        })}
      </div>

      {macroCooldown && (
        <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-400 text-xs text-center text-amber-200 font-semibold">
          Synthetic cadence detected — brief anti-macro cooldown active! Tap naturally!
        </div>
      )}

      {/* Giant Tactile Turbo Pad */}
      <button
        type="button"
        data-testid="tap-race-pad"
        disabled={state.phase !== 'racing' || macroCooldown}
        onPointerDown={(e) => {
          e.preventDefault();
          handleTap();
        }}
        className={`w-full h-40 rounded-3xl border-2 flex flex-col items-center justify-center gap-2 transition-transform active:scale-95 ${
          state.phase === 'racing'
            ? 'bg-gradient-to-br from-emerald-500/30 via-cyan-500/25 to-violet-600/30 border-cyan-400 shadow-neon-cyan cursor-pointer'
            : 'bg-cosmos-900/60 border-white/10 opacity-60 cursor-not-allowed'
        }`}
      >
        <Zap className="w-10 h-10 text-cyan-300" />
        <span className="text-2xl font-black tracking-wider text-white">
          {state.phase === 'countdown'
            ? `GET READY (${countdownSec})`
            : state.phase === 'racing'
              ? 'TAP / PRESS SPACE!'
              : 'RACE COMPLETE'}
        </span>
        <span className="text-xs text-slate-300">
          Your Taps: {myRacer?.taps ?? 0} / {state.targetTaps}
        </span>
      </button>
    </div>
  );
}
