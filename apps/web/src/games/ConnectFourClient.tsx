'use client';

import React, { useEffect, useState } from 'react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

interface ConnectFourState {
  rows: number;
  cols: number;
  grid: ('R' | 'Y' | null)[][];
  colorByPlayer: Record<string, 'R' | 'Y'>;
  currentTurnColor: 'R' | 'Y';
  currentTurnPlayerId: string;
  turnDeadlineTs: number;
  winningCells: [number, number][] | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
}

export default function ConnectFourClient({
  state,
  myPlayerId,
  players,
}: {
  state: ConnectFourState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  const [now, setNow] = useState(Date.now());
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!state || state.finished || state.currentTurnPlayerId !== myPlayerId) return;
      if (/^[1-7]$/.test(e.key)) {
        const col = Number(e.key) - 1;
        if (col >= 0 && col < state.cols) {
          e.preventDefault();
          realtimeClient.sendGameAction('connect-four', 'drop_disc', { col });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, myPlayerId]);

  if (!state) return <div className="p-8 text-center text-slate-400">Loading Plasma Rack...</div>;

  const isMyTurn = !state.finished && state.currentTurnPlayerId === myPlayerId;
  const myColor = state.colorByPlayer[myPlayerId];
  const activePlayer = players.find((p) => p.id === state.currentTurnPlayerId);
  const secondsLeft = Math.max(0, Math.ceil((state.turnDeadlineTs - now) / 1000));

  const isWinCoord = (r: number, c: number) =>
    state.winningCells?.some(([wr, wc]) => wr === r && wc === c) ?? false;

  return (
    <div className="flex flex-col items-center gap-4 py-3 select-none">
      <div className="w-full max-w-lg rounded-2xl bg-cosmos-900/90 border border-white/10 p-3.5 flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-400 font-semibold">
            {myColor ? `Your Disc: ${myColor === 'R' ? 'Pink Plasma' : 'Cyan Solar'}` : 'Spectating'}
          </div>
          <div className="text-sm font-bold text-white mt-0.5">
            {state.finished
              ? state.isDraw
                ? 'Full Rack — Draw!'
                : `${players.find((p) => p.id === state.winnerPlayerId)?.displayName || 'Winner'} Connected 4!`
              : isMyTurn
                ? 'Your Turn — Select a Column to Drop'
                : `${activePlayer?.displayName || 'Opponent'} is aiming...`}
          </div>
        </div>
        {!state.finished && (
          <div className="px-3 py-1 rounded-xl bg-cosmos-950 border border-white/10 font-mono text-sm font-bold text-cyan-300">
            {secondsLeft}s
          </div>
        )}
      </div>

      {/* Column Drop Buttons + 7x6 Rack */}
      <div className="p-3 sm:p-4 rounded-3xl bg-cosmos-800/95 border-2 border-violet-500/35 shadow-2xl">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
          {Array.from({ length: 7 }, (_, col) => {
            const colFull = state.grid[0][col] !== null;
            const canDrop = isMyTurn && !colFull;
            return (
              <button
                key={col}
                type="button"
                data-testid={`c4-col-${col}`}
                disabled={!canDrop}
                onMouseEnter={() => setHoverCol(col)}
                onMouseLeave={() => setHoverCol(null)}
                onClick={() =>
                  realtimeClient.sendGameAction('connect-four', 'drop_disc', { col })
                }
                className="flex flex-col gap-1.5 sm:gap-2.5 group focus:outline-none"
              >
                {Array.from({ length: 6 }, (__, row) => {
                  const val = state.grid[row][col];
                  const win = isWinCoord(row, col);
                  const preview =
                    canDrop && hoverCol === col && val === null && (row === 5 || state.grid[row + 1][col] !== null);

                  return (
                    <div
                      key={row}
                      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full border transition-all flex items-center justify-center ${
                        win
                          ? 'ring-4 ring-emerald-400 border-white scale-105'
                          : 'border-white/15 bg-cosmos-950'
                      }`}
                    >
                      {val === 'R' && (
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-pink-400 to-rose-600 shadow-[0_0_14px_rgba(236,72,153,0.75)]" />
                      )}
                      {val === 'Y' && (
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-cyan-300 to-cyan-500 shadow-[0_0_14px_rgba(6,182,212,0.75)]" />
                      )}
                      {val === null && preview && (
                        <div
                          className={`w-7 h-7 rounded-full opacity-35 ${
                            state.currentTurnColor === 'R' ? 'bg-pink-400' : 'bg-cyan-300'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
