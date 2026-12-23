'use client';

import React, { useEffect } from 'react';
import { Timer } from 'lucide-react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

interface ReflexPlayerRound {
  reacted: boolean;
  falseStart: boolean;
  reactionMs: number | null;
  roundScore: number;
}

interface ReflexPlayerTotals {
  playerId: string;
  totalScore: number;
  bestReactionMs: number | null;
  falseStarts: number;
}

interface FastestFingerPublicState {
  currentRound: number;
  totalRounds: number;
  phase: 'arming' | 'signal' | 'round_summary' | 'finished';
  roundResults: Record<string, ReflexPlayerRound>;
  totals: Record<string, ReflexPlayerTotals>;
  statusBanner: string;
  finished: boolean;
}

export default function FastestFingerClient({
  state,
  myPlayerId,
  players,
}: {
  state: FastestFingerPublicState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.repeat) return;
      if (e.key === ' ' && state && !state.finished) {
        e.preventDefault();
        realtimeClient.sendGameAction('fastest-finger', 'react');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state]);

  if (!state) return <div className="p-8 text-center text-slate-400">Arming Reflex Chamber...</div>;

  const myRound = state.roundResults[myPlayerId];

  const padStyle =
    state.phase === 'signal'
      ? 'bg-emerald-500 border-emerald-200 text-cosmos-950 shadow-[0_0_55px_rgba(16,185,129,0.75)]'
      : state.phase === 'arming'
        ? 'bg-rose-950/90 border-rose-500/60 text-rose-200'
        : 'bg-cosmos-900 border-white/15 text-slate-200';

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-5 py-4 px-3 select-none">
      <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-cosmos-900 border border-white/10">
        <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
          Round {state.currentRound} of {state.totalRounds}
        </span>
        <span className="text-xs text-slate-300">{state.statusBanner}</span>
      </div>

      {/* Zero-Pulse Signal Zone */}
      <button
        type="button"
        data-testid="reflex-pad"
        disabled={state.finished || Boolean(myRound?.reacted)}
        onPointerDown={(e) => {
          e.preventDefault();
          if (!state.finished && !myRound?.reacted) {
            realtimeClient.sendGameAction('fastest-finger', 'react');
          }
        }}
        className={`w-full h-56 rounded-3xl border-2 flex flex-col items-center justify-center gap-2 transition-colors ${padStyle}`}
      >
        <Timer className="w-11 h-11" />
        <span className="text-2xl sm:text-3xl font-black tracking-wide">
          {myRound?.falseStart
            ? 'FALSE START! (0 pts)'
            : myRound?.reacted
              ? `${myRound.reactionMs} ms (+${myRound.roundScore} pts)`
              : state.phase === 'signal'
                ? 'TAP / SPACE NOW!'
                : state.phase === 'arming'
                  ? 'WAIT FOR GREEN...'
                  : 'PREPARING NEXT SIGNAL...'}
        </span>
      </button>

      {/* Live Standings */}
      <div className="rounded-2xl bg-cosmos-900/95 border border-white/10 p-4 space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Reflex Telemetry Standings
        </div>
        {players.map((p) => {
          const tot = state.totals[p.id];
          const rr = state.roundResults[p.id];
          return (
            <div
              key={p.id}
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-cosmos-950/80 border border-white/5 text-xs"
            >
              <span className="font-bold text-white">{p.displayName}</span>
              <div className="flex items-center gap-3 font-mono">
                <span className="text-slate-400">
                  {rr?.falseStart
                    ? 'False Start'
                    : rr?.reactionMs !== null && rr?.reactionMs !== undefined
                      ? `${rr.reactionMs}ms`
                      : '...'}
                </span>
                <span className="text-emerald-300 font-bold">{tot?.totalScore ?? 0} pts</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
