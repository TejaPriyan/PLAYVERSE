'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Flame,
  KeyRound,
  Play,
  Plus,
  Search,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { PLAYABLE_GAMES } from '@playverse/game-registry';
import type {
  FriendEntry,
  PlatformHomeSummary,
  PlayerIdentity,
  PlayerProfile,
  RoomSnapshot,
} from '@playverse/shared-types';
import { GameCard } from '@/components/GameCard';
import { apiFetch, saveReconnectTokenForRoom, setStoredSessionToken } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

export default function HomePage() {
  const router = useRouter();
  const identity = usePlayverseStore((s) => s.identity);
  const recentlyPlayedIds = usePlayverseStore((s) => s.recentlyPlayedIds);
  const setJoinModalOpen = usePlayverseStore((s) => s.setJoinModalOpen);
  const setCreateModalOpen = usePlayverseStore((s) => s.setCreateModalOpen);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [homeData, setHomeData] = useState<PlatformHomeSummary | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickLaunching, setQuickLaunching] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const summary = await apiFetch<PlatformHomeSummary>('/api/home');
        if (active) setHomeData(summary);
      } catch {
        // Ignore transient initial warmup
      }
      if (identity) {
        try {
          const [profRes, socialRes] = await Promise.all([
            apiFetch<{ profile: PlayerProfile }>('/api/profile'),
            apiFetch<{ friends: FriendEntry[] }>('/api/social/friends'),
          ]);
          if (active) {
            setProfile(profRes.profile);
            setFriends(socialRes.friends);
          }
        } catch {
          // Guest might still be initializing
        }
      }
    };
    void load();
    const timer = window.setInterval(load, 12000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [identity?.id]);

  const playCounts = homeData?.playCountsByGame || {};

  const featuredGames = useMemo(
    () =>
      PLAYABLE_GAMES.filter((g) =>
        ['neon-kart-3d', 'pixel-shooter', 'chaos-survival', 'ludo'].includes(g.id)
      ),
    []
  );

  const popularGames = useMemo(
    () =>
      [...PLAYABLE_GAMES]
        .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
        .slice(0, 4),
    [playCounts]
  );

  const newReleases = useMemo(
    () => [...PLAYABLE_GAMES].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 4),
    []
  );

  const twoPlayerGames = useMemo(
    () => PLAYABLE_GAMES.filter((g) => g.maxPlayers === 2 || g.tags.includes('two-player')).slice(0, 4),
    []
  );

  const fourPlusGames = useMemo(
    () => PLAYABLE_GAMES.filter((g) => g.maxPlayers >= 4).slice(0, 4),
    []
  );

  const recentlyPlayedGames = useMemo(
    () =>
      recentlyPlayedIds
        .map((id) => PLAYABLE_GAMES.find((g) => g.id === id))
        .filter((g): g is (typeof PLAYABLE_GAMES)[number] => Boolean(g)),
    [recentlyPlayedIds]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return PLAYABLE_GAMES.filter((g) =>
      `${g.title} ${g.tagline} ${g.category} ${g.tags.join(' ')}`.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const handleQuickPlay = async (gameId: string) => {
    if (quickLaunching) return;
    soundEngine.play('click');
    setQuickLaunching(gameId);
    try {
      const res = await apiFetch<{
        room: RoomSnapshot;
        reconnectToken: string;
        sessionToken?: string;
        identity?: PlayerIdentity;
      }>('/api/rooms/quick-match', {
        method: 'POST',
        body: JSON.stringify({ gameId }),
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
        title: 'Quick Match Error',
        message: err instanceof Error ? err.message : 'Unable to start quick match.',
      });
    } finally {
      setQuickLaunching(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-12">
      {/* Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative rounded-3xl overflow-hidden glass p-8 sm:p-12 shadow-glow-lg border border-white/15 bg-gradient-to-br from-cosmos-800/80 via-cosmos-900/90 to-cosmos-950/95"
      >
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-violet-600/25 blur-3xl pointer-events-none animate-pulse-glow"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-cyan-500/20 blur-3xl pointer-events-none animate-pulse-glow"
        />

        <div className="relative z-10 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/35 text-xs font-bold text-violet-200">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>One Gaming Universe • Instant Browser Multiplayer</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight text-glow-white">
              Create a Room. Share the Code.{' '}
              <span className="bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400 bg-clip-text text-transparent">
                Play Together Live.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
              Jump into server-authoritative 2D &amp; 3D games—from Grandmaster Chess, Ludo Royale,
              and Cipher Word Clash to 2D Pixel Arena Shooter, 3D Neon Kart Racing, and Original
              Chaos—with zero downloads required.
            </p>

            {/* Primary Hero CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/games"
                data-testid="hero-play-now-btn"
                onClick={() => soundEngine.play('click')}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-black bg-gradient-to-r from-violet-600 via-violet-500 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 text-white shadow-glow-lg hover:shadow-neon-cyan transition-all hover:scale-105"
              >
                <Play className="w-4 h-4 fill-current" />
                Play Now
              </Link>

              <button
                type="button"
                data-testid="hero-create-room-btn"
                onClick={() => {
                  soundEngine.play('click');
                  setCreateModalOpen(true, 'tic-tac-toe');
                }}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold bg-cosmos-800/80 hover:bg-cosmos-700 text-white border border-violet-400/40 hover:border-violet-400 transition-all shadow-sm hover:shadow-neon-violet/30"
              >
                <Plus className="w-4 h-4 text-violet-400" />
                Create Room
              </button>

              <button
                type="button"
                data-testid="hero-join-code-btn"
                onClick={() => {
                  soundEngine.play('click');
                  setJoinModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold bg-cosmos-900/80 hover:bg-cosmos-800 text-cyan-300 border border-cyan-500/40 hover:border-cyan-400 transition-all shadow-sm hover:shadow-neon-cyan/30"
              >
                <KeyRound className="w-4 h-4" />
                Join with Code
              </button>
            </div>

            {/* Instant Search Bar */}
            <div className="pt-2 max-w-lg">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search playable games (Chess, Ludo, 3D Kart, Shooter, Chaos...)"
                  aria-label="Search games"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl glass border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 transition-all"
                />
              </div>
            </div>
          </div>

          {/* Live Platform Pulse + Player Snapshot */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl glass border border-white/8 hover:border-emerald-500/30 transition-colors">
              <div className="text-xs text-slate-400">Connected Players</div>
              <div className="text-2xl font-black text-emerald-400 mt-1 font-mono text-glow-white">
                {homeData?.onlinePlayers ?? 1}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Real-time WebSocket sessions</div>
            </div>

            <div className="p-4 rounded-2xl glass border border-white/8 hover:border-cyan-500/30 transition-colors">
              <div className="text-xs text-slate-400">Active Match Rooms</div>
              <div className="text-2xl font-black text-cyan-300 mt-1 font-mono text-glow-cyan">
                {homeData?.activeRoomsCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Private &amp; public lobbies</div>
            </div>

            <div className="col-span-2 p-4 rounded-2xl glass border border-white/8 flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400">
                  Your Stats ({identity?.displayName || 'Guest'})
                </div>
                <div className="text-sm font-bold text-white mt-0.5">
                  Level {profile?.level ?? identity?.level ?? 1} •{' '}
                  {profile?.statsSummary.wins ?? 0} Wins •{' '}
                  {profile?.eloRating ?? identity?.eloRating ?? 1200} Elo
                </div>
              </div>
              <Link
                href="/profile"
                className="px-3.5 py-1.5 rounded-xl bg-violet-600/30 hover:bg-violet-600/50 border border-violet-400/40 text-xs font-bold text-violet-200 transition-all hover:shadow-neon-violet/30"
              >
                Profile
              </Link>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Instant Search Results */}
      {searchQuery.trim() && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">
              Search Results for “{searchQuery}” ({searchResults.length})
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-cyan-400 hover:underline"
            >
              Clear Search
            </button>
          </div>
          {searchResults.length === 0 ? (
            <div className="p-6 rounded-2xl bg-cosmos-900 border border-white/10 text-sm text-slate-400">
              No playable games matched that search. Browse the{' '}
              <Link href="/games" className="text-cyan-400 underline">
                Full Game Library
              </Link>
              .
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {searchResults.map((g) => (
                <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Quick-Play Bar & Open Public Rooms */}
      <section className="rounded-3xl glass p-6 space-y-4 shadow-glow-lg border border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white text-glow-cyan">Instant Quick-Play Matchmaking</h2>
          </div>
          <span className="text-xs text-slate-400">
            Joins an open public room or launches a fresh public lobby
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {PLAYABLE_GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              disabled={quickLaunching !== null}
              onClick={() => handleQuickPlay(g.id)}
              className="px-4 py-2.5 rounded-xl bg-cosmos-800/60 hover:bg-violet-600/20 border border-white/8 hover:border-violet-400/40 text-xs font-bold text-white transition-all hover:shadow-neon-violet/20 disabled:opacity-50"
            >
              {quickLaunching === g.id ? 'Matching...' : `⚡ ${g.title}`}
            </button>
          ))}
        </div>

        {homeData && homeData.publicRooms.length > 0 && (
          <div className="pt-2 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Open Public Rooms Waiting Now
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {homeData.publicRooms.map((rm) => (
                <Link
                  key={rm.roomId}
                  href={`/room/${rm.code}`}
                  className="flex items-center justify-between p-3.5 rounded-xl glass border border-emerald-500/30 hover:border-emerald-400 hover:shadow-neon-emerald/20 transition-all"
                >
                  <div>
                    <div className="text-xs font-bold text-white">{rm.gameTitle}</div>
                    <div className="text-[11px] text-slate-400">
                      Host: {rm.hostName} • Code: <span className="font-mono text-cyan-300">{rm.code}</span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                    {rm.playerCount}/{rm.maxPlayers} Join
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Recently Played Shelf (shown when user has played at least 1 game) */}
      {recentlyPlayedGames.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-white">Recently Played by You</h2>
            <Link href="/games" className="text-xs font-bold text-cyan-400 hover:underline">
              All Games →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recentlyPlayedGames.slice(0, 4).map((g) => (
              <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
            ))}
          </div>
        </section>
      )}

      {/* Featured Universe Games */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-400" />
            <h2 className="text-xl font-black text-white text-glow-white">Featured Flagship Games</h2>
          </div>
          <Link
            href="/games"
            className="inline-flex items-center gap-1 text-xs font-bold text-cyan-300 hover:text-cyan-200"
          >
            Explore Library <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {featuredGames.map((g) => (
            <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
          ))}
        </div>
      </section>

      {/* Popular & Trending Multiplayer */}
      <section className="space-y-4">
        <h2 className="text-xl font-black text-white text-glow-white">Popular &amp; Trending Multiplayer</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {popularGames.map((g) => (
            <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
          ))}
        </div>
      </section>

      {/* New Releases */}
      <section className="space-y-4">
        <h2 className="text-xl font-black text-white text-glow-white">New Releases</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {newReleases.map((g) => (
            <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
          ))}
        </div>
      </section>

      {/* 2-Player Duels & 4+ Player Party */}
      <div className="grid lg:grid-cols-2 gap-8">
        <section className="space-y-4">
          <h2 className="text-lg font-black text-white text-glow-white">Head-to-Head Duels (2 Players)</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {twoPlayerGames.slice(0, 2).map((g) => (
              <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-black text-white text-glow-white">Squad &amp; Party Chaos (4+ Players)</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {fourPlusGames.slice(0, 2).map((g) => (
              <GameCard key={g.id} game={g} playsCount={playCounts[g.id] || 0} />
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Dashboard Grid: Daily Challenges, Global Leaderboard, Friends Online, Recent Matches & Announcements */}
      <section className="grid lg:grid-cols-3 gap-6">
        {/* Daily Challenges + Friends Online */}
        <div className="space-y-6">
          <div className="rounded-2xl glass p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white text-glow-white">Daily Challenges</h3>
            </div>
            {(homeData?.dailyChallenges || []).map((dc) => (
              <div
                key={dc.id}
                className="p-3 rounded-xl bg-cosmos-950/80 border border-white/5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">{dc.title}</span>
                  <span className="text-amber-300 font-mono">+{dc.xpReward} XP</span>
                </div>
                <p className="text-[11px] text-slate-400">{dc.description}</p>
                <div className="h-2 rounded-full bg-cosmos-800 overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, (dc.currentValue / dc.targetValue) * 100)}%` }}
                    className={`h-full ${dc.completed ? 'bg-emerald-400' : 'bg-violet-500'}`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl glass p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white text-glow-white">Friends Online</h3>
              </div>
              <Link href="/social" className="text-xs text-cyan-400 hover:underline">
                Manage
              </Link>
            </div>
            {friends.filter((f) => f.isOnline).length === 0 ? (
              <p className="text-xs text-slate-400">
                No friends online right now. Add friends on the{' '}
                <Link href="/social" className="text-cyan-300 underline">
                  Friends tab
                </Link>{' '}
                or share a room code directly!
              </p>
            ) : (
              friends
                .filter((f) => f.isOnline)
                .map((f) => (
                  <div
                    key={f.playerId}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-cosmos-950/80 border border-white/5 text-xs hover:bg-cosmos-900/60 transition-colors"
                  >
                    <span className="font-bold text-white">{f.displayName}</span>
                    {f.activeRoomCode && f.allowJoin ? (
                      <Link
                        href={`/room/${f.activeRoomCode}`}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-cosmos-950 font-bold transition-colors"
                      >
                        Join {f.activeGameTitle}
                      </Link>
                    ) : (
                      <span className="text-emerald-400">Online</span>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>

        {/* Global Leaderboard */}
        <div className="rounded-2xl glass p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white text-glow-white">Global Leaderboard</h3>
            </div>
            <Link href="/leaderboards" className="text-xs text-cyan-400 hover:underline">
              Full Rankings
            </Link>
          </div>

          {!homeData || homeData.globalLeaderboard.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-cosmos-950/60 rounded-xl">
              No ranked matches recorded yet. Complete a match to claim #1 on the leaderboard!
            </div>
          ) : (
            <div className="space-y-2">
              {homeData.globalLeaderboard.slice(0, 7).map((row) => (
                <div
                  key={row.playerId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-cosmos-950/60 border border-white/5 text-xs hover:bg-cosmos-900/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 text-center font-mono font-bold text-amber-300">
                      #{row.rank}
                    </span>
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-white font-bold"
                      style={{ backgroundColor: row.avatarColor }}
                    >
                      {row.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="font-bold text-white truncate max-w-[110px]">
                      {row.displayName}
                    </span>
                  </div>
                  <div className="font-mono text-cyan-300">
                    {row.eloRating} Elo • {row.wins}W
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recently Completed Matches & Announcements */}
        <div className="space-y-6">
          <div className="rounded-2xl glass p-5 space-y-3">
            <h3 className="text-base font-bold text-white text-glow-white">Recently Completed Matches</h3>
            {!homeData || homeData.recentMatches.length === 0 ? (
              <p className="text-xs text-slate-400">
                Live match outcomes appear here as soon as games conclude.
              </p>
            ) : (
              <div className="space-y-2">
                {homeData.recentMatches.slice(0, 5).map((m) => (
                  <div
                    key={m.matchId}
                    className="p-2.5 rounded-xl bg-cosmos-950/80 border border-white/5 text-xs hover:bg-cosmos-900/60 transition-colors"
                  >
                    <div className="flex justify-between font-bold text-white">
                      <span>{m.gameTitle}</span>
                      <span className="text-slate-400 font-mono">{m.roomCode}</span>
                    </div>
                    <div className="text-[11px] text-emerald-300 mt-0.5">
                      {m.isDraw
                        ? 'Ended in a Draw'
                        : `Winner: ${m.winnerNames.join(', ') || 'Completed'}`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl glass p-5 space-y-3">
            <h3 className="text-base font-bold text-white text-glow-white">Platform Updates</h3>
            {(homeData?.announcements || []).map((ann) => (
              <div
                key={ann.id}
                className="p-3 rounded-xl bg-cosmos-950/80 border border-white/5 space-y-1"
              >
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-violet-500/20 text-violet-300">
                    {ann.tag}
                  </span>
                  <span className="text-xs font-bold text-white">{ann.title}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{ann.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
