'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, X } from 'lucide-react';
import { isValidRoomCode, normalizeRoomCode } from '@playverse/game-protocol';
import { apiFetch } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';

export function JoinCodeModal() {
  const router = useRouter();
  const open = usePlayverseStore((s) => s.joinModalOpen);
  const setOpen = usePlayverseStore((s) => s.setJoinModalOpen);
  const [rawInput, setRawInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const extractCode = (val: string): string => {
    const trimmed = val.trim();
    const joinMatch = trimmed.match(/\/(?:join|room)\/([a-zA-Z0-9\-_]+)/i);
    if (joinMatch) return normalizeRoomCode(joinMatch[1]);
    return normalizeRoomCode(trimmed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = extractCode(rawInput);

    if (!isValidRoomCode(code)) {
      soundEngine.play('error');
      setError('Invalid code format. Enter a 6-character room code (e.g. K7M2PX).');
      return;
    }

    setLoading(true);
    try {
      await apiFetch(`/api/rooms/${code}`);
      soundEngine.play('click');
      setOpen(false);
      setRawInput('');
      router.push(`/room/${code}`);
    } catch (err) {
      soundEngine.play('error');
      setError(err instanceof Error ? err.message : 'Room not found.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl bg-cosmos-800 border border-white/15 shadow-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
              <KeyRound className="w-5 h-5" />
            </div>
            <h2 id="join-modal-title" className="text-lg font-bold text-white">
              Join Room with Code
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-300 mb-4">
          Paste a 6-character room code or shareable invitation link from your host.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="room-code-input" className="sr-only">
              Room Code
            </label>
            <input
              id="room-code-input"
              data-testid="join-code-input"
              type="text"
              autoFocus
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. K7M2PX"
              className="w-full px-4 py-3 rounded-xl bg-cosmos-950 border border-white/15 text-center text-xl font-mono font-bold tracking-widest uppercase text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {error && (
            <div
              role="alert"
              data-testid="join-code-error"
              className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !rawInput.trim()}
              data-testid="join-code-submit"
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-cyan-500 hover:bg-cyan-400 text-cosmos-950 transition-colors disabled:opacity-50"
            >
              {loading ? 'Joining...' : 'Join Match Lobby'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
