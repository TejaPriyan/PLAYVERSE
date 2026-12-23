'use client';

import React, { useEffect, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import type { RoomPlayer } from '@playverse/shared-types';
import { realtimeClient } from '@/lib/ws-client';

type TileEval = 'correct' | 'present' | 'absent';

interface WordGuessingView {
  maxAttempts: number;
  deadlineTs: number;
  myGuesses: { word: string; evals: TileEval[] }[];
  myHints: Record<number, string>;
  myHintsUsed: number;
  mySolved: boolean;
  myScore: number;
  opponents: {
    playerId: string;
    attemptCount: number;
    solved: boolean;
    exhausted: boolean;
    score: number;
    colorGrid: TileEval[][];
  }[];
  revealedSecretWord: string | null;
  finished: boolean;
}

const KEY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
];

export default function WordGuessingClient({
  state,
  myPlayerId,
  players,
}: {
  state: WordGuessingView | null;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const canType =
    Boolean(state) &&
    !state!.finished &&
    !state!.mySolved &&
    state!.myGuesses.length < state!.maxAttempts;

  useEffect(() => {
    setDraft('');
  }, [state?.myGuesses.length]);

  const handleKeyInput = (k: string) => {
    if (!canType) return;
    if (k === 'BACK' || k === 'BACKSPACE') {
      setDraft((d) => d.slice(0, -1));
      return;
    }
    if (k === 'ENTER') {
      if (draft.length === 5) {
        realtimeClient.sendGameAction('word-guessing', 'submit_word', { word: draft });
      }
      return;
    }
    if (/^[A-Z]$/.test(k) && draft.length < 5) {
      setDraft((d) => d + k);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const upper = e.key.toUpperCase();
      if (upper === 'ENTER' || upper === 'BACKSPACE' || /^[A-Z]$/.test(upper)) {
        e.preventDefault();
        handleKeyInput(upper);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, state?.finished]);

  if (!state) return <div className="p-8 text-center text-slate-400">Initializing Cipher Vault...</div>;

  // Build keyboard letter colors
  const letterStatus: Record<string, TileEval> = {};
  for (const g of state.myGuesses) {
    g.word.split('').forEach((ch, idx) => {
      const ev = g.evals[idx];
      if (ev === 'correct') letterStatus[ch] = 'correct';
      else if (ev === 'present' && letterStatus[ch] !== 'correct') letterStatus[ch] = 'present';
      else if (!letterStatus[ch]) letterStatus[ch] = 'absent';
    });
  }

  const secLeft = Math.max(0, Math.ceil((state.deadlineTs - now) / 1000));

  return (
    <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-6 py-3 px-2 select-none">
      {/* Main 5x6 Board + On-Screen Keyboard */}
      <div className="flex flex-col items-center gap-4">
        <div className="w-full max-w-md flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-cosmos-900 border border-white/10">
          <div className="text-xs font-bold text-white">
            {state.finished && state.revealedSecretWord
              ? `Secret Word: ${state.revealedSecretWord}`
              : state.mySolved
                ? `Cracked! (${state.myScore} pts)`
                : `Guess ${Math.min(6, state.myGuesses.length + 1)}/6`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canType || state.myHintsUsed >= 2}
              onClick={() => realtimeClient.sendGameAction('word-guessing', 'use_hint')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/40 text-amber-200 text-xs font-bold"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Hint ({2 - state.myHintsUsed})
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-cosmos-950 font-mono text-xs font-bold text-cyan-300">
              {secLeft}s
            </span>
          </div>
        </div>

        {/* 6 Rows x 5 Tiles */}
        <div className="grid grid-rows-6 gap-2">
          {Array.from({ length: 6 }, (_, rowIdx) => {
            const submitted = state.myGuesses[rowIdx];
            const isActiveRow = rowIdx === state.myGuesses.length && canType;

            return (
              <div key={rowIdx} className="grid grid-cols-5 gap-2">
                {Array.from({ length: 5 }, (__, colIdx) => {
                  const ch = submitted
                    ? submitted.word[colIdx]
                    : isActiveRow
                      ? draft[colIdx] || ''
                      : '';
                  const hintCh = !submitted && state.myHints[colIdx] ? state.myHints[colIdx] : null;
                  const evalType = submitted?.evals[colIdx];

                  const bgClass =
                    evalType === 'correct'
                      ? 'bg-emerald-500 border-emerald-400 text-cosmos-950'
                      : evalType === 'present'
                        ? 'bg-amber-400 border-amber-300 text-cosmos-950'
                        : evalType === 'absent'
                          ? 'bg-slate-700/80 border-slate-600 text-slate-200'
                          : isActiveRow
                            ? 'bg-cosmos-900 border-cyan-400/50 text-white'
                            : 'bg-cosmos-950/80 border-white/10 text-slate-400';

                  return (
                    <div
                      key={colIdx}
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 flex items-center justify-center text-xl font-black uppercase relative ${bgClass}`}
                    >
                      {ch || (hintCh ? <span className="opacity-40 text-amber-300">{hintCh}</span> : '')}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Responsive On-Screen Keyboard */}
        <div className="w-full max-w-md space-y-1.5 pt-1">
          {KEY_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex justify-center gap-1">
              {row.map((k) => {
                const st = letterStatus[k];
                const keyColor =
                  st === 'correct'
                    ? 'bg-emerald-500 text-cosmos-950'
                    : st === 'present'
                      ? 'bg-amber-400 text-cosmos-950'
                      : st === 'absent'
                        ? 'bg-cosmos-950 text-slate-500 border border-white/5'
                        : 'bg-cosmos-800 hover:bg-cosmos-700 text-white border border-white/10';

                return (
                  <button
                    key={k}
                    type="button"
                    data-testid={`word-key-${k}`}
                    disabled={!canType}
                    onClick={() => handleKeyInput(k)}
                    className={`${
                      k.length > 1 ? 'px-2.5 text-[11px]' : 'w-8 sm:w-9 text-xs'
                    } h-10 rounded-lg font-bold transition-colors ${keyColor}`}
                  >
                    {k === 'BACK' ? '⌫' : k}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Live Rival Color Telemetry */}
      <div className="w-full max-w-xs rounded-2xl bg-cosmos-900/90 border border-white/10 p-4 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Live Cipher Race Telemetry
        </div>
        {state.opponents.map((opp) => {
          const p = players.find((pl) => pl.id === opp.playerId);
          return (
            <div
              key={opp.playerId}
              className="p-3 rounded-xl bg-cosmos-950/80 border border-white/5 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">
                  {p?.displayName || 'Player'} {opp.playerId === myPlayerId ? '(You)' : ''}
                </span>
                <span className="font-mono text-cyan-300">{opp.score} pts</span>
              </div>
              <div className="flex flex-col gap-1">
                {opp.colorGrid.map((row, ri) => (
                  <div key={ri} className="flex gap-1">
                    {row.map((cell, ci) => (
                      <span
                        key={ci}
                        className={`w-3.5 h-3.5 rounded-sm ${
                          cell === 'correct'
                            ? 'bg-emerald-500'
                            : cell === 'present'
                              ? 'bg-amber-400'
                              : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                ))}
                {opp.colorGrid.length === 0 && (
                  <span className="text-[11px] text-slate-500">Thinking...</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
