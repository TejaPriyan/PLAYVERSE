'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Clock, Lock, Play, Smartphone, Users } from 'lucide-react';
import { CATEGORY_LABELS } from '@playverse/game-registry';
import type { GamePluginMetadata, PlayerIdentity, RoomSnapshot } from '@playverse/shared-types';
import { GameArtwork } from './GameArtwork';
import { apiFetch, saveReconnectTokenForRoom, setStoredSessionToken } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

export function GameCard({
  game,
  playsCount = 0,
}: {
  game: GamePluginMetadata;
  playsCount?: number;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const handleQuickCreateRoom = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (game.status !== 'playable' || creating) return;
    soundEngine.play('click');
    setCreating(true);
    try {
      const res = await apiFetch<{
        room: RoomSnapshot;
        reconnectToken: string;
        sessionToken?: string;
        identity?: PlayerIdentity;
      }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ gameId: game.id, isPrivate: true }),
      });
      if (res.sessionToken && res.identity) {
        setStoredSessionToken(res.sessionToken);
        realtimeClient.reauthenticateWithNewToken(res.sessionToken, res.identity);
      }
      saveReconnectTokenForRoom(res.room.code, res.reconnectToken);
      router.push(`/room/${res.room.code}`);
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Could not create room',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setCreating(false);
    }
  };

  const playerLabel =
    game.minPlayers === game.maxPlayers
      ? `${game.minPlayers} Players`
      : `${game.minPlayers}–${game.maxPlayers} Players`;

  return (
    <article
      data-testid={`game-card-${game.id}`}
      className="group relative flex flex-col rounded-2xl glass hover:border-violet-500/50 transition-all duration-300 overflow-hidden hover:shadow-glow-lg hover:-translate-y-1"
    >
      {/* Hover glow effect */}
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-2xl bg-gradient-to-br from-violet-500/0 via-transparent to-cyan-500/0 group-hover:from-violet-500/5 group-hover:to-cyan-500/5 transition-all duration-500 pointer-events-none"
      />

      <Link href={`/games/${game.id}`} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 relative">
        <GameArtwork game={game} className="h-44" />
        {/* Gradient overlay on artwork */}
        <div className="absolute inset-0 bg-gradient-to-t from-cosmos-950/80 via-transparent to-transparent pointer-events-none" />
      </Link>

      <div className="relative flex-1 flex flex-col p-4 gap-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-violet-300 px-2 py-0.5 rounded-md bg-violet-500/10 border border-violet-500/20">
            {CATEGORY_LABELS[game.category]}
          </span>
          {playsCount > 0 && (
            <span className="text-[11px] text-slate-400 font-mono">{playsCount} played</span>
          )}
        </div>

        <Link
          href={`/games/${game.id}`}
          className="text-base font-bold text-white group-hover:text-cyan-300 transition-colors line-clamp-1"
        >
          {game.title}
        </Link>

        <p className="text-xs text-slate-300/80 line-clamp-2 leading-relaxed">
          {game.tagline}
        </p>

        {/* Capabilities Row */}
        <div className="mt-auto pt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cosmos-950/80 border border-white/5">
            <Users className="w-3 h-3 text-cyan-400" />
            {playerLabel}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cosmos-950/80 border border-white/5">
            <Clock className="w-3 h-3 text-violet-400" />
            ~{game.estimatedDurationMinutes}m
          </span>
          {game.supportsMobile && (
            <span
              title="Touch & Mobile Supported"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
            >
              <Smartphone className="w-3 h-3" />
              Mobile
            </span>
          )}
          {game.supportsPrivateRoom && game.status === 'playable' && (
            <span
              title="Private Room Codes Supported"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-300"
            >
              <Lock className="w-3 h-3" />
              Room Code
            </span>
          )}
        </div>

        <p className="text-[11px] text-slate-500 truncate" title={game.controls.desktop}>
          Controls: {game.controls.desktop}
        </p>

        {game.status === 'playable' ? (
          <div className="pt-2 grid grid-cols-2 gap-2">
            <Link
              href={`/games/${game.id}`}
              onClick={() => soundEngine.play('click')}
              data-testid={`open-game-${game.id}`}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-violet-500 hover:from-violet-500 hover:to-violet-400 text-white transition-all shadow-neon-violet/50 hover:shadow-neon-violet focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play
            </Link>
            <button
              type="button"
              disabled={creating}
              onClick={handleQuickCreateRoom}
              data-testid={`quick-room-${game.id}`}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-cosmos-900/80 hover:bg-cosmos-800 text-cyan-300 border border-cyan-500/25 hover:border-cyan-400/50 transition-all disabled:opacity-50 hover:shadow-neon-cyan/30"
            >
              {creating ? 'Creating...' : 'Create Room'}
            </button>
          </div>
        ) : (
          <div className="pt-2">
            <Link
              href={`/games/${game.id}`}
              className="w-full inline-flex items-center justify-center px-3 py-2.5 rounded-xl text-xs font-semibold bg-cosmos-900/80 hover:bg-cosmos-800 text-slate-300 border border-white/8 transition-colors"
            >
              View Architecture Spec
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}
