'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bot,
  Cpu,
  Gamepad2,
  KeyRound,
  Lock,
  Monitor,
  Smartphone,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { CATEGORY_LABELS, getGameById, PLAYABLE_GAMES } from '@playverse/game-registry';
import type {
  LeaderboardRow,
  PlayerIdentity,
  PublicRoomListing,
  RoomSnapshot,
} from '@playverse/shared-types';
import { GameArtwork } from '@/components/GameArtwork';
import { GameCard } from '@/components/GameCard';
import { apiFetch, saveReconnectTokenForRoom, setStoredSessionToken } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

export default function GameDetailsPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params?.slug || '';
  const game = getGameById(slug);

  const setJoinModalOpen = usePlayverseStore((s) => s.setJoinModalOpen);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [playsCount, setPlaysCount] = useState(0);
  const [selectedMode, setSelectedMode] = useState(game?.modes[0]?.id || 'standard');
  const [selectedMap, setSelectedMap] = useState(game?.maps[0]?.id || 'default');
  const [launching, setLaunching] = useState<string | null>(null);

  useEffect(() => {
    if (!game) return;
    setSelectedMode(game.modes[0]?.id || 'standard');
    setSelectedMap(game.maps[0]?.id || 'default');

    apiFetch<{
      publicRooms: PublicRoomListing[];
      leaderboard: LeaderboardRow[];
      playsCount: number;
    }>(`/api/games/${game.id}`)
      .then((res) => {
        setPublicRooms(res.publicRooms || []);
        setLeaderboard(res.leaderboard || []);
        setPlaysCount(res.playsCount || 0);
      })
      .catch(() => {});
  }, [game?.id]);

  const similarGames = useMemo(() => {
    if (!game) return [];
    return PLAYABLE_GAMES.filter(
      (g) => g.id !== game.id && (g.category === game.category || g.dimension === game.dimension)
    ).slice(0, 4);
  }, [game]);

  if (!game) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-black text-white">Game Not Found</h1>
        <Link
          href="/games"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Library
        </Link>
      </div>
    );
  }

  const createAndEnterRoom = async (opts: { isPrivate: boolean; withPracticeBot?: boolean; kind: string }) => {
    if (launching || game.status !== 'playable') return;
    soundEngine.play('click');
    setLaunching(opts.kind);
    try {
      const res = await apiFetch<{
        room: RoomSnapshot;
        reconnectToken: string;
        sessionToken?: string;
        identity?: PlayerIdentity;
      }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          gameId: game.id,
          isPrivate: opts.isPrivate,
          modeId: selectedMode,
          mapId: selectedMap,
          withPracticeBot: Boolean(opts.withPracticeBot),
        }),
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
        title: 'Unable to create room',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setLaunching(null);
    }
  };

  const handleQuickMatch = async () => {
    if (launching || game.status !== 'playable') return;
    soundEngine.play('click');
    setLaunching('quick');
    try {
      const res = await apiFetch<{
        room: RoomSnapshot;
        reconnectToken: string;
        sessionToken?: string;
        identity?: PlayerIdentity;
      }>('/api/rooms/quick-match', {
        method: 'POST',
        body: JSON.stringify({ gameId: game.id }),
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
        title: 'Quick Match failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setLaunching(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      <Link
        href="/games"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-cyan-300"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Game Library
      </Link>

      {/* Main Hero Card */}
      <div className="grid lg:grid-cols-12 gap-8 rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl">
        <div className="lg:col-span-5 space-y-4">
          <GameArtwork game={game} className="h-64 rounded-2xl border border-white/10" />

          <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
            <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
              <div className="text-slate-400">Players</div>
              <div className="font-bold text-white mt-0.5">
                {game.minPlayers === game.maxPlayers
                  ? `${game.minPlayers}`
                  : `${game.minPlayers}–${game.maxPlayers}`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
              <div className="text-slate-400">Engine</div>
              <div className="font-bold text-cyan-300 mt-0.5 uppercase">{game.dimension}</div>
            </div>
            <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
              <div className="text-slate-400">Matches</div>
              <div className="font-bold text-violet-300 mt-0.5 font-mono">{playsCount}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-violet-600/25 border border-violet-400/35 text-xs font-bold text-violet-200">
                {CATEGORY_LABELS[game.category]}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-cosmos-950 border border-white/10 text-xs text-slate-300">
                Difficulty: {game.difficulty}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-cosmos-950 border border-white/10 text-xs text-slate-300">
                ~{game.estimatedDurationMinutes} min match
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-white">{game.title}</h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {game.description}
            </p>

            {game.status === 'playable' && (
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Mode
                  </label>
                  <select
                    value={selectedMode}
                    onChange={(e) => setSelectedMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white"
                  >
                    {game.modes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Map / Arena
                  </label>
                  <select
                    value={selectedMap}
                    onChange={(e) => setSelectedMap(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white"
                  >
                    {game.maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {game.status === 'playable' ? (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                data-testid="create-private-room-btn"
                disabled={launching !== null}
                onClick={() => createAndEnterRoom({ isPrivate: true, kind: 'private' })}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-black bg-violet-600 hover:bg-violet-500 text-white shadow-neon-violet transition-colors"
              >
                <Lock className="w-4 h-4" />
                {launching === 'private' ? 'Creating Room...' : 'Create Private Room'}
              </button>

              {game.supportsQuickMatch && (
                <button
                  type="button"
                  data-testid="quick-match-btn"
                  disabled={launching !== null}
                  onClick={handleQuickMatch}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-bold bg-cyan-500 hover:bg-cyan-400 text-cosmos-950 transition-colors"
                >
                  <Zap className="w-4 h-4" />
                  {launching === 'quick' ? 'Matching...' : 'Quick Match'}
                </button>
              )}

              {game.supportsSinglePlayerPractice && (
                <button
                  type="button"
                  data-testid="solo-practice-btn"
                  disabled={launching !== null}
                  onClick={() =>
                    createAndEnterRoom({ isPrivate: true, withPracticeBot: true, kind: 'bot' })
                  }
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm font-bold bg-cosmos-800 hover:bg-cosmos-700 text-emerald-300 border border-emerald-400/35 transition-colors"
                >
                  <Bot className="w-4 h-4" />
                  {launching === 'bot' ? 'Starting...' : 'Practice vs [BOT]'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setJoinModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm font-bold bg-cosmos-950 hover:bg-cosmos-800 text-slate-200 border border-white/15"
              >
                <KeyRound className="w-4 h-4 text-cyan-400" />
                Join Existing Code
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-cosmos-950 border border-white/10 text-xs text-slate-300">
              <strong className="text-cyan-300">Planned Phase {game.phase} Module:</strong> This
              concept is registered in the 50-game PLAYVERSE plugin specification ({game.networkModel}{' '}
              pipeline). Select any of the 10 LIVE games to play right now!
            </div>
          )}
        </div>
      </div>

      {/* Rules, Controls, Open Rooms & Leaderboard */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Rules & Controls */}
        <div className="lg:col-span-2 rounded-3xl bg-cosmos-900/85 border border-white/10 p-6 space-y-6">
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-violet-400" />
              Game Rules &amp; Win Conditions
            </h2>
            <ul className="space-y-2 text-sm text-slate-300">
              {game.rules.map((r, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div className="p-4 rounded-2xl bg-cosmos-950/80 border border-white/5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                <Monitor className="w-4 h-4" />
                Desktop Controls
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{game.controls.desktop}</p>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-950/80 border border-white/5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Smartphone className="w-4 h-4" />
                Mobile &amp; Tablet Controls
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{game.controls.mobile}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-violet-400" />
              Recommended: {game.recommendedDevice}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-cyan-400" />
              Networking: {game.networkModel}
            </span>
          </div>
        </div>

        {/* Open Rooms + Game Leaderboard */}
        <div className="space-y-6">
          {game.status === 'playable' && (
            <div className="rounded-3xl bg-cosmos-900/85 border border-white/10 p-5 space-y-3">
              <h3 className="text-base font-bold text-white">Open Public Rooms</h3>
              {publicRooms.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No open public lobbies waiting right now. Click <strong>Quick Match</strong> or{' '}
                  <strong>Create Private Room</strong> to host!
                </p>
              ) : (
                publicRooms.map((r) => (
                  <Link
                    key={r.roomId}
                    href={`/room/${r.code}`}
                    className="flex items-center justify-between p-3 rounded-xl bg-cosmos-950 border border-cyan-500/30 hover:border-cyan-400 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">Host: {r.hostName}</div>
                      <div className="text-slate-400 font-mono">Code: {r.code}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-500 text-cosmos-950 font-bold">
                      {r.playerCount}/{r.maxPlayers} Join
                    </span>
                  </Link>
                ))
              )}
            </div>
          )}

          <div className="rounded-3xl bg-cosmos-900/85 border border-white/10 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white">{game.title} Top Players</h3>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400">
                Be the first to claim #1 on the {game.title} leaderboard!
              </p>
            ) : (
              leaderboard.map((row) => (
                <div
                  key={row.playerId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-cosmos-950/80 border border-white/5 text-xs"
                >
                  <span className="font-bold text-white">
                    #{row.rank} {row.displayName}
                  </span>
                  <span className="font-mono text-cyan-300">
                    {row.eloRating} Elo ({row.wins}W)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Similar Playable Games */}
      {similarGames.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-black text-white">Similar Playable Games</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {similarGames.map((sg) => (
              <GameCard key={sg.id} game={sg} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
