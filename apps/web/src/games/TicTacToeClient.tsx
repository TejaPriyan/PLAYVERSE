'use client';

import React, { useEffect, useState } from 'react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

interface TicTacToeState {
  board: ('X' | 'O' | null)[];
  marksByPlayer: Record<string, 'X' | 'O'>;
  playerByMark: Record<'X' | 'O', string>;
  currentTurnMark: 'X' | 'O';
  currentTurnPlayerId: string;
  turnDeadlineTs: number;
  turnDurationMs: number;
  moveCount: number;
  winningLine: number[] | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
  lastMoveIndex: number | null;
}

export default function TicTacToeClient({
  state,
  myPlayerId,
  players,
}: {
  state: TicTacToeState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  const [now, setNow] = useState(Date.now());
  const [focusIdx, setFocusIdx] = useState(4);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!state || state.finished) return;
      if (e.key === 'ArrowRight') setFocusIdx((i) => (i + 1) % 9);
      else if (e.key === 'ArrowLeft') setFocusIdx((i) => (i + 8) % 9);
      else if (e.key === 'ArrowDown') setFocusIdx((i) => (i + 3) % 9);
      else if (e.key === 'ArrowUp') setFocusIdx((i) => (i + 6) % 9);
      else if (e.key === 'Enter' || e.key === ' ') {
        if (state.currentTurnPlayerId === myPlayerId && state.board[focusIdx] === null) {
          e.preventDefault();
          realtimeClient.sendGameAction('tic-tac-toe', 'place_mark', { index: focusIdx });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, myPlayerId, focusIdx]);

  if (!state) {
    return <div className="p-8 text-center text-slate-400">Synchronizing Cyber Grid...</div>;
  }

  const isMyTurn = !state.finished && state.currentTurnPlayerId === myPlayerId;
  const myMark = state.marksByPlayer[myPlayerId];
  const activePlayer = players.find((p) => p.id === state.currentTurnPlayerId);
  const secondsLeft = Math.max(0, Math.ceil((state.turnDeadlineTs - now) / 1000));

  return (
    <div className="flex flex-col items-center justify-center gap-5 py-4 px-2 select-none">
      {/* Turn Header */}
      <div className="w-full max-w-md rounded-2xl glass-strong border border-white/15 p-4 shadow-glow-lg flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
            {myMark ? `You play as ${myMark}` : 'Spectating'}
          </div>
          <div
            data-testid="ttt-turn-banner"
            className={`text-sm font-bold mt-0.5 ${
              state.finished
                ? 'text-amber-300 text-glow-white animate-slide-up'
                : isMyTurn
                  ? 'text-cyan-300 text-glow-cyan'
                  : 'text-slate-200'
            }`}
          >
            {state.finished
              ? state.isDraw
                ? 'Round Draw!'
                : `${players.find((p) => p.id === state.winnerPlayerId)?.displayName || 'Winner'} Wins!`
              : isMyTurn
                ? `Your Turn (${state.currentTurnMark}) — Place Mark`
                : `Waiting for ${activePlayer?.displayName || 'Opponent'} (${state.currentTurnMark})`}
          </div>
        </div>

        {!state.finished && (
          <div className="px-3.5 py-1.5 rounded-xl bg-cosmos-950/80 border border-cyan-500/30 font-mono text-sm font-bold text-cyan-300 shadow-neon-cyan/20">
            {secondsLeft}s
          </div>
        )}
      </div>

      {/* 3x3 Tactical Grid */}
      <div
        role="grid"
        aria-label="Tic-Tac-Toe Board"
        className="grid grid-cols-3 gap-3.5 sm:gap-4 p-5 rounded-3xl glass border border-white/15 shadow-glow-lg"
      >
        {state.board.map((cell, idx) => {
          const isWinCell = state.winningLine?.includes(idx) ?? false;
          const isLast = state.lastMoveIndex === idx;
          const canClick = isMyTurn && cell === null;

          return (
            <button
              key={idx}
              type="button"
              data-testid={`ttt-cell-${idx}`}
              aria-label={`Cell ${idx + 1}: ${cell || 'empty'}`}
              disabled={!canClick}
              onClick={() =>
                realtimeClient.sendGameAction('tic-tac-toe', 'place_mark', { index: idx })
              }
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-2xl flex items-center justify-center text-4xl sm:text-5xl font-black transition-all duration-200 border ${
                isWinCell
                  ? 'bg-emerald-500/25 border-emerald-400 shadow-neon-emerald scale-105 animate-pulse'
                  : isLast
                    ? 'bg-cosmos-800/90 border-violet-400/70 shadow-neon-violet/30'
                    : canClick
                      ? 'bg-cosmos-950/90 border-white/10 hover:border-cyan-400 hover:shadow-neon-cyan hover:scale-[1.03] cursor-pointer'
                      : 'bg-cosmos-950/70 border-white/8 cursor-default'
              }`}
            >
              {cell === 'X' && (
                <span className="text-cyan-400 text-glow-cyan drop-shadow-[0_0_16px_rgba(6,182,212,0.9)]">
                  X
                </span>
              )}
              {cell === 'O' && (
                <span className="text-pink-400 text-glow-violet drop-shadow-[0_0_16px_rgba(236,72,153,0.9)]">
                  O
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
