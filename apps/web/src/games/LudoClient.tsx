'use client';

import React from 'react';
import { Dices, Shield } from 'lucide-react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

interface LudoPlayerState {
  playerId: string;
  color: LudoColor;
  tokens: [number, number, number, number];
  finishedCount: number;
  captures: number;
}

interface LudoPublicState {
  players: LudoPlayerState[];
  tokensToWin: number;
  activePlayerIndex: number;
  currentTurnPlayerId: string;
  phase: 'roll' | 'move' | 'finished';
  lastDice: number | null;
  legalTokenIndices: number[];
  lastEventText: string;
  turnDeadlineTs: number;
  winnerPlayerId: string | null;
  finished: boolean;
}

// Exact 52-cell clockwise outer cross track on a 15x15 (0..14) Ludo board!
const MAIN_TRACK_COORDS: [number, number][] = [
  // Red start (0) moving right along row 6
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  // Up col 6
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  // Top turn
  [7, 0], [8, 0],
  // Green start (13) moving down col 8
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  // Right along row 6
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  // Right turn
  [14, 7], [14, 8],
  // Yellow start (26) moving left along row 8
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  // Down col 8
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  // Bottom turn
  [7, 14], [6, 14],
  // Blue start (39) moving up col 6
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  // Left along row 8
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  // Left turn back toward Red
  [0, 7], [0, 6],
];

const START_OFFSETS: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const HOME_STRETCH_COORDS: Record<LudoColor, [number, number][]> = {
  red: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  green: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  yellow: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  blue: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

const YARD_TOKEN_COORDS: Record<LudoColor, [number, number][]> = {
  red: [[1.8, 1.8], [3.8, 1.8], [1.8, 3.8], [3.8, 3.8]],
  green: [[10.2, 1.8], [12.2, 1.8], [10.2, 3.8], [12.2, 3.8]],
  yellow: [[10.2, 10.2], [12.2, 10.2], [10.2, 12.2], [12.2, 12.2]],
  blue: [[1.8, 10.2], [3.8, 10.2], [1.8, 12.2], [3.8, 12.2]],
};

const CENTER_FINISH_COORDS: Record<LudoColor, [number, number]> = {
  red: [6.4, 7],
  green: [7, 6.4],
  yellow: [7.6, 7],
  blue: [7, 7.6],
};

const COLOR_HEX: Record<LudoColor, string> = {
  red: '#f43f5e',
  green: '#10b981',
  yellow: '#eab308',
  blue: '#06b6d4',
};

function getTokenBoardPosition(color: LudoColor, progress: number, tokenIdx: number): [number, number] {
  if (progress === -1) return YARD_TOKEN_COORDS[color][tokenIdx];
  if (progress >= 0 && progress <= 50) {
    const globalIdx = (START_OFFSETS[color] + progress) % 52;
    return MAIN_TRACK_COORDS[globalIdx];
  }
  if (progress >= 51 && progress <= 55) {
    return HOME_STRETCH_COORDS[color][progress - 51];
  }
  return CENTER_FINISH_COORDS[color];
}

export default function LudoClient({
  state,
  myPlayerId,
  players,
}: {
  state: LudoPublicState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  if (!state) return <div className="p-8 text-center text-slate-400">Preparing Ludo Royale...</div>;

  const isMyTurn = !state.finished && state.currentTurnPlayerId === myPlayerId;
  const activeSeat = state.players[state.activePlayerIndex];
  const activeRoomPlayer = players.find((p) => p.id === state.currentTurnPlayerId);

  return (
    <div className="flex flex-col lg:flex-row items-center justify-center gap-6 py-3 px-2 select-none">
      {/* SVG 15x15 Ludo Cross Board */}
      <div className="w-full max-w-[430px] aspect-square rounded-3xl bg-cosmos-900 p-2.5 border-2 border-white/15 shadow-2xl">
        <svg viewBox="0 0 15 15" className="w-full h-full rounded-2xl bg-cosmos-950">
          {/* 4 Colored Home Yards */}
          <rect x="0" y="0" width="6" height="6" fill="#f43f5e" fillOpacity="0.22" stroke="#f43f5e" strokeWidth="0.08" />
          <rect x="9" y="0" width="6" height="6" fill="#10b981" fillOpacity="0.22" stroke="#10b981" strokeWidth="0.08" />
          <rect x="9" y="9" width="6" height="6" fill="#eab308" fillOpacity="0.22" stroke="#eab308" strokeWidth="0.08" />
          <rect x="0" y="9" width="6" height="6" fill="#06b6d4" fillOpacity="0.22" stroke="#06b6d4" strokeWidth="0.08" />

          {/* Main 52-cell Track */}
          {MAIN_TRACK_COORDS.map(([cx, cy], idx) => {
            const isSafe = SAFE_INDICES.has(idx);
            let tint = '#1e293b';
            if (idx === 0) tint = '#f43f5e55';
            if (idx === 13) tint = '#10b98155';
            if (idx === 26) tint = '#eab30855';
            if (idx === 39) tint = '#06b6d455';
            return (
              <g key={`track-${idx}`}>
                <rect
                  x={cx}
                  y={cy}
                  width="1"
                  height="1"
                  fill={tint}
                  stroke="#334155"
                  strokeWidth="0.05"
                />
                {isSafe && (
                  <text
                    x={cx + 0.5}
                    y={cy + 0.68}
                    textAnchor="middle"
                    fontSize="0.52"
                    fill="#e2e8f0"
                    opacity="0.75"
                  >
                    ★
                  </text>
                )}
              </g>
            );
          })}

          {/* Colored Home Stretches */}
          {(Object.entries(HOME_STRETCH_COORDS) as [LudoColor, [number, number][]][]).map(
            ([color, cells]) =>
              cells.map(([cx, cy], i) => (
                <rect
                  key={`${color}-hs-${i}`}
                  x={cx}
                  y={cy}
                  width="1"
                  height="1"
                  fill={COLOR_HEX[color]}
                  fillOpacity="0.35"
                  stroke={COLOR_HEX[color]}
                  strokeWidth="0.05"
                />
              ))
          )}

          {/* Center Crown Goal */}
          <rect x="6" y="6" width="3" height="3" fill="#1e1b4b" stroke="#8b5cf6" strokeWidth="0.08" />
          <text x="7.5" y="7.85" textAnchor="middle" fontSize="0.95" fill="#fbbf24">
            👑
          </text>

          {/* Player Tokens */}
          {state.players.map((lp) =>
            lp.tokens.map((prog, tIdx) => {
              const [gx, gy] = getTokenBoardPosition(lp.color, prog, tIdx);
              const isLegal =
                isMyTurn &&
                state.phase === 'move' &&
                lp.playerId === myPlayerId &&
                state.legalTokenIndices.includes(tIdx);
              // Slight micro-offset so stacked tokens remain distinct
              const jitterX = (tIdx % 2 === 0 ? -0.09 : 0.09) * (prog >= 0 && prog < 56 ? 1 : 0);
              const jitterY = (tIdx < 2 ? -0.09 : 0.09) * (prog >= 0 && prog < 56 ? 1 : 0);

              return (
                <g
                  key={`${lp.color}-${tIdx}`}
                  onClick={() => {
                    if (isLegal) {
                      realtimeClient.sendGameAction('ludo', 'move_token', { tokenIndex: tIdx });
                    }
                  }}
                  style={{ cursor: isLegal ? 'pointer' : 'default' }}
                >
                  {isLegal && (
                    <circle
                      cx={gx + 0.5 + jitterX}
                      cy={gy + 0.5 + jitterY}
                      r="0.48"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="0.09"
                    />
                  )}
                  <circle
                    cx={gx + 0.5 + jitterX}
                    cy={gy + 0.5 + jitterY}
                    r="0.34"
                    fill={COLOR_HEX[lp.color]}
                    stroke="#0f172a"
                    strokeWidth="0.08"
                  />
                  <text
                    x={gx + 0.5 + jitterX}
                    y={gy + 0.62 + jitterY}
                    textAnchor="middle"
                    fontSize="0.34"
                    fontWeight="bold"
                    fill="#ffffff"
                  >
                    {tIdx + 1}
                  </text>
                </g>
              );
            })
          )}
        </svg>
      </div>

      {/* Controls & Standings Panel */}
      <div className="w-full max-w-xs rounded-2xl bg-cosmos-900/95 border border-white/10 p-4 space-y-4">
        <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Active Turn
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span
              className="w-3.5 h-3.5 rounded-full"
              style={{ backgroundColor: COLOR_HEX[activeSeat.color] }}
            />
            <span className="text-sm font-bold text-white">
              {activeRoomPlayer?.displayName || 'Player'} ({activeSeat.color.toUpperCase()})
            </span>
          </div>
          <p className="text-xs text-cyan-300 mt-1.5">{state.lastEventText}</p>
        </div>

        {/* Dice Action Box */}
        <div className="flex flex-col items-center gap-3 p-4 rounded-2xl bg-cosmos-800/80 border border-white/10">
          <div className="w-16 h-16 rounded-2xl bg-cosmos-950 border-2 border-violet-400/50 flex items-center justify-center text-3xl font-black text-white shadow-neon-violet">
            {state.lastDice ?? '🎲'}
          </div>

          <button
            type="button"
            data-testid="ludo-roll-btn"
            disabled={!isMyTurn || state.phase !== 'roll'}
            onClick={() => realtimeClient.sendGameAction('ludo', 'roll_dice')}
            className="w-full py-2.5 rounded-xl text-sm font-bold bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Dices className="w-4 h-4" />
            {isMyTurn && state.phase === 'roll' ? 'Roll Server Dice' : 'Waiting...'}
          </button>

          {isMyTurn && state.phase === 'move' && (
            <div className="w-full space-y-1.5">
              <div className="text-xs text-center text-emerald-300 font-semibold">
                Select a legal token to move +{state.lastDice}:
              </div>
              <div className="grid grid-cols-2 gap-2">
                {state.legalTokenIndices.map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`ludo-move-token-${idx}`}
                    onClick={() =>
                      realtimeClient.sendGameAction('ludo', 'move_token', { tokenIndex: idx })
                    }
                    className="py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-cosmos-950"
                  >
                    Move Token #{idx + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Player Progress List */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Goal: {state.tokensToWin} Tokens Home</span>
            <Shield className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          {state.players.map((lp) => {
            const rp = players.find((p) => p.id === lp.playerId);
            return (
              <div
                key={lp.playerId}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-cosmos-950/80 border border-white/5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: COLOR_HEX[lp.color] }}
                  />
                  <span className="font-semibold text-white truncate max-w-[115px]">
                    {rp?.displayName || lp.color}
                  </span>
                </div>
                <div className="text-slate-300 font-mono">
                  👑 {lp.finishedCount}/{state.tokensToWin} • ⚔ {lp.captures}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
