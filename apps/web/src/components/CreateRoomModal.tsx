'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PlusCircle, X } from 'lucide-react';
import { PLAYABLE_GAMES } from '@playverse/game-registry';
import type { PlayerIdentity, RoomSnapshot } from '@playverse/shared-types';
import { apiFetch, saveReconnectTokenForRoom, setStoredSessionToken } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

export function CreateRoomModal() {
  const router = useRouter();
  const open = usePlayverseStore((s) => s.createModalOpen);
  const defaultGameId = usePlayverseStore((s) => s.createModalDefaultGameId);
  const setOpen = usePlayverseStore((s) => s.setCreateModalOpen);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [gameId, setGameId] = useState(defaultGameId);
  const [isPrivate, setIsPrivate] = useState(true);
  const [withPracticeBot, setWithPracticeBot] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setGameId(defaultGameId);
  }, [defaultGameId]);

  if (!open) return null;

  const selectedGame = PLAYABLE_GAMES.find((g) => g.id === gameId) || PLAYABLE_GAMES[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    soundEngine.play('click');
    try {
      const res = await apiFetch<{
        room: RoomSnapshot;
        reconnectToken: string;
        sessionToken?: string;
        identity?: PlayerIdentity;
      }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          gameId: selectedGame.id,
          isPrivate,
          withPracticeBot,
        }),
      });
      if (res.sessionToken && res.identity) {
        setStoredSessionToken(res.sessionToken);
        realtimeClient.reauthenticateWithNewToken(res.sessionToken, res.identity);
      }
      saveReconnectTokenForRoom(res.room.code, res.reconnectToken);
      setOpen(false);
      router.push(`/room/${res.room.code}`);
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Room creation failed',
        message: err instanceof Error ? err.message : 'Unable to create room.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl bg-cosmos-800 border border-white/15 shadow-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/35 flex items-center justify-center text-violet-300">
              <PlusCircle className="w-5 h-5" />
            </div>
            <h2 id="create-modal-title" className="text-lg font-bold text-white">
              Create Multiplayer Room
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

        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="select-game-room" className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Select Game
            </label>
            <select
              id="select-game-room"
              value={gameId}
              onChange={(e) => setGameId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-cosmos-950 border border-white/15 text-sm text-white focus:outline-none focus:border-violet-400"
            >
              {PLAYABLE_GAMES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.dimension} • {g.minPlayers}–{g.maxPlayers}P)
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-400">{selectedGame.tagline}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setIsPrivate(true)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                isPrivate
                  ? 'bg-violet-600/20 border-violet-400 text-white'
                  : 'bg-cosmos-950/70 border-white/10 text-slate-300'
              }`}
            >
              <div className="text-xs font-bold">Private Room</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Invite friends with a 6-char code
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIsPrivate(false)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                !isPrivate
                  ? 'bg-cyan-500/20 border-cyan-400 text-white'
                  : 'bg-cosmos-950/70 border-white/10 text-slate-300'
              }`}
            >
              <div className="text-xs font-bold">Public Lobby</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Listed in Quick Match & Home
              </div>
            </button>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-cosmos-950/60 border border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={withPracticeBot}
              onChange={(e) => setWithPracticeBot(e.target.checked)}
              className="rounded border-white/20 text-violet-500 focus:ring-violet-500"
            />
            <span className="text-xs text-slate-200">
              Pre-add a clearly labeled <strong>[BOT]</strong> opponent for instant solo practice
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              data-testid="confirm-create-room"
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-violet-600 hover:bg-violet-500 text-white shadow-neon-violet transition-colors disabled:opacity-50"
            >
              {loading ? 'Generating Code...' : 'Create Room & Get Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
