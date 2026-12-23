'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Flag, Handshake } from 'lucide-react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

interface ChessPublicState {
  fen: string;
  turn: 'w' | 'b';
  currentTurnPlayerId: string;
  whitePlayerId: string;
  blackPlayerId: string;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  inCheck: boolean;
  moveHistorySan: string[];
  lastMove: { from: string; to: string } | null;
  drawOfferedBy: string | null;
  endReason: string | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
}

const PIECE_UNICODE: Record<string, string> = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚',
};

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function ChessClient({
  state,
  myPlayerId,
  players,
}: {
  state: ChessPublicState | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(
    null
  );
  const [localTickOffsetMs, setLocalTickOffsetMs] = useState(0);

  useEffect(() => {
    setLocalTickOffsetMs(0);
    if (!state || state.finished) return;
    const started = Date.now();
    const id = window.setInterval(() => {
      setLocalTickOffsetMs(Date.now() - started);
    }, 250);
    return () => window.clearInterval(id);
  }, [state]);

  const chessHelper = useMemo(() => {
    const c = new Chess();
    if (state?.fen) {
      try {
        c.load(state.fen);
      } catch {
        // fallback initial
      }
    }
    return c;
  }, [state?.fen]);

  if (!state) return <div className="p-8 text-center text-slate-400">Setting up 64 squares...</div>;

  const amBlack = myPlayerId === state.blackPlayerId && myPlayerId !== state.whitePlayerId;
  const isMyTurn = !state.finished && state.currentTurnPlayerId === myPlayerId;

  const legalMovesFromSelected = selectedSq
    ? chessHelper.moves({ square: selectedSq as Square, verbose: true })
    : [];
  const legalTargetSet = new Set(legalMovesFromSelected.map((m) => m.to));

  const whiteClock =
    state.turn === 'w' && !state.finished
      ? Math.max(0, state.whiteRemainingMs - localTickOffsetMs)
      : state.whiteRemainingMs;
  const blackClock =
    state.turn === 'b' && !state.finished
      ? Math.max(0, state.blackRemainingMs - localTickOffsetMs)
      : state.blackRemainingMs;

  const whitePlayer = players.find((p) => p.id === state.whitePlayerId);
  const blackPlayer = players.find((p) => p.id === state.blackPlayerId);

  const files = amBlack
    ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']
    : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = amBlack ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];

  const handleSquareClick = (sq: string) => {
    if (!isMyTurn) return;

    if (selectedSq && legalTargetSet.has(sq as Square)) {
      const moveObj = legalMovesFromSelected.find((m) => m.to === sq);
      if (moveObj?.promotion) {
        setPendingPromotion({ from: selectedSq, to: sq });
        return;
      }
      realtimeClient.sendGameAction('chess', 'move', { from: selectedSq, to: sq });
      setSelectedSq(null);
      return;
    }

    const piece = chessHelper.get(sq as Square);
    if (piece && piece.color === state.turn) {
      setSelectedSq(sq === selectedSq ? null : sq);
    } else {
      setSelectedSq(null);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-6 py-3 px-2 select-none">
      {/* Board Column */}
      <div className="flex flex-col gap-3 items-center">
        {/* Top Opponent Bar */}
        <div className="w-full max-w-[432px] flex items-center justify-between px-4 py-2.5 rounded-2xl glass-strong border border-white/12 shadow-md">
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-slate-900 border border-white/40 shadow-sm" />
            <span className="text-sm font-bold text-white">
              {amBlack ? whitePlayer?.displayName || 'White' : blackPlayer?.displayName || 'Black'}
            </span>
          </div>
          <span className="font-mono text-base font-bold px-2.5 py-0.5 rounded-lg bg-cosmos-950/80 text-cyan-300 text-glow-cyan border border-cyan-500/30">
            {formatClock(amBlack ? whiteClock : blackClock)}
          </span>
        </div>

        {/* 8x8 Chessboard */}
        <div className="relative p-2.5 rounded-3xl glass border-2 border-violet-500/40 shadow-glow-lg">
          <div className="grid grid-cols-8 w-[312px] h-[312px] sm:w-[416px] sm:h-[416px] rounded-2xl overflow-hidden shadow-inner">
            {ranks.map((rank, rIdx) =>
              files.map((file, fIdx) => {
                const sq = `${file}${rank}`;
                const isLight = (rIdx + fIdx) % 2 === 0;
                const piece = chessHelper.get(sq as Square);
                const isSelected = selectedSq === sq;
                const isLegal = legalTargetSet.has(sq as Square);
                const isLast = state.lastMove?.from === sq || state.lastMove?.to === sq;
                const isCheckedKing =
                  state.inCheck && piece?.type === 'k' && piece.color === state.turn;

                return (
                  <button
                    key={sq}
                    type="button"
                    data-testid={`chess-sq-${sq}`}
                    onClick={() => handleSquareClick(sq)}
                    className={`relative flex items-center justify-center text-3xl sm:text-4xl transition-colors focus:outline-none ${
                      isCheckedKing
                        ? 'bg-rose-600/80'
                        : isSelected
                          ? 'bg-cyan-500/55'
                          : isLast
                            ? isLight
                              ? 'bg-violet-400/45'
                              : 'bg-violet-600/45'
                            : isLight
                              ? 'bg-slate-200/90'
                              : 'bg-cosmos-700'
                    }`}
                  >
                    {piece && (
                      <span
                        className={
                          piece.color === 'w'
                            ? 'text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)]'
                            : 'text-cosmos-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]'
                        }
                      >
                        {PIECE_UNICODE[`${piece.color}${piece.type}`]}
                      </span>
                    )}
                    {isLegal && !piece && (
                      <span className="w-3 h-3 rounded-full bg-cyan-400/85 shadow-neon-cyan" />
                    )}
                    {isLegal && piece && (
                      <span className="absolute inset-1 rounded-full border-2 border-rose-400 pointer-events-none" />
                    )}
                    {fIdx === 0 && (
                      <span className="absolute top-0.5 left-1 text-[9px] font-bold opacity-55 text-cyan-400">
                        {rank}
                      </span>
                    )}
                    {rIdx === 7 && (
                      <span className="absolute bottom-0.5 right-1 text-[9px] font-bold opacity-55 text-cyan-400">
                        {file}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Pawn Promotion Picker */}
          {pendingPromotion && (
            <div className="absolute inset-0 bg-cosmos-950/85 backdrop-blur-sm flex flex-col items-center justify-center gap-3 rounded-2xl">
              <div className="text-sm font-bold text-white">Promote Pawn To:</div>
              <div className="flex gap-2">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => {
                      realtimeClient.sendGameAction('chess', 'move', {
                        ...pendingPromotion,
                        promotion: promo,
                      });
                      setPendingPromotion(null);
                      setSelectedSq(null);
                    }}
                    className="w-14 h-14 rounded-xl bg-cosmos-800 hover:bg-violet-600 border border-white/15 text-3xl text-white"
                  >
                    {PIECE_UNICODE[`${state.turn}${promo}`]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Player Bar */}
        <div className="w-full max-w-[432px] flex items-center justify-between px-4 py-2.5 rounded-2xl glass-strong border border-white/12 shadow-md">
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm ring-1 ring-white/50" />
            <span className="text-sm font-bold text-white">
              {amBlack ? blackPlayer?.displayName || 'Black' : whitePlayer?.displayName || 'White'}
            </span>
            {state.inCheck && isMyTurn && (
              <span className="px-2 py-0.5 rounded bg-rose-500/25 text-rose-300 text-[11px] font-bold animate-pulse border border-rose-500/35">
                CHECK!
              </span>
            )}
          </div>
          <span className="font-mono text-base font-bold px-2.5 py-0.5 rounded-lg bg-cosmos-950/80 text-emerald-300 border border-emerald-500/30">
            {formatClock(amBlack ? blackClock : whiteClock)}
          </span>
        </div>
      </div>

      {/* Move History & Match Controls */}
      <div className="w-full max-w-xs rounded-2xl glass-strong border border-white/12 shadow-glow-lg p-4 flex flex-col gap-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Move Notation ({state.moveHistorySan.length} plies)
        </div>

        <div className="h-48 overflow-y-auto rounded-xl bg-cosmos-950/80 p-2.5 text-xs font-mono text-slate-200 space-y-1">
          {state.moveHistorySan.length === 0 ? (
            <div className="text-slate-500">White to move...</div>
          ) : (
            Array.from({ length: Math.ceil(state.moveHistorySan.length / 2) }, (_, idx) => (
              <div key={idx} className="grid grid-cols-7 gap-1">
                <span className="col-span-1 text-slate-500">{idx + 1}.</span>
                <span className="col-span-3 text-cyan-200">
                  {state.moveHistorySan[idx * 2] || ''}
                </span>
                <span className="col-span-3 text-violet-200">
                  {state.moveHistorySan[idx * 2 + 1] || ''}
                </span>
              </div>
            ))
          )}
        </div>

        {state.drawOfferedBy && state.drawOfferedBy !== myPlayerId && !state.finished && (
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 space-y-2">
            <div className="text-xs font-semibold text-amber-200">Opponent offered a draw.</div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => realtimeClient.sendGameAction('chess', 'accept_draw')}
                className="flex-1 py-1.5 rounded-lg bg-emerald-500 text-cosmos-950 text-xs font-bold"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => realtimeClient.sendGameAction('chess', 'decline_draw')}
                className="flex-1 py-1.5 rounded-lg bg-cosmos-800 text-slate-200 text-xs font-semibold"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {!state.finished &&
          (myPlayerId === state.whitePlayerId || myPlayerId === state.blackPlayerId) && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => realtimeClient.sendGameAction('chess', 'offer_draw')}
                className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-cosmos-800 hover:bg-cosmos-700 border border-white/10 text-xs font-semibold text-slate-200"
              >
                <Handshake className="w-3.5 h-3.5" />
                Offer Draw
              </button>
              <button
                type="button"
                onClick={() => realtimeClient.sendGameAction('chess', 'resign')}
                className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-semibold text-rose-300"
              >
                <Flag className="w-3.5 h-3.5" />
                Resign
              </button>
            </div>
          )}
      </div>
    </div>
  );
}
