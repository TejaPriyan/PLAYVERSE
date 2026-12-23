'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Eye,
  Flag,
  LogOut,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Share2,
  ShieldBan,
  Trophy,
  UserMinus,
  UserPlus,
  VolumeX,
} from 'lucide-react';
import { normalizeRoomCode } from '@playverse/game-protocol';
import { getPlayableGameById, PLAYABLE_GAMES } from '@playverse/game-registry';
import type { FriendEntry } from '@playverse/shared-types';
import { GameStageLoader } from '@/games/GameStageLoader';
import { apiFetch } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

const QUICK_EMOTES = ['🔥', '👏', '😂', '⚡', '👑', '🎯'];

export default function RoomLobbyAndMatchPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = normalizeRoomCode(params?.code || '');

  const identity = usePlayverseStore((s) => s.identity);
  const room = usePlayverseStore((s) => s.activeRoom);
  const gameState = usePlayverseStore((s) => s.gameState);
  const matchResults = usePlayverseStore((s) => s.matchResults);
  const unlockedAchievements = usePlayverseStore((s) => s.unlockedAchievements);
  const chatMessages = usePlayverseStore((s) => s.chatMessages);
  const roomError = usePlayverseStore((s) => s.roomError);
  const mutedPlayerIds = usePlayverseStore((s) => s.mutedPlayerIds);
  const toggleMutePlayer = usePlayverseStore((s) => s.toggleMutePlayer);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [chatInput, setChatInput] = useState('');
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [reportTarget, setReportTarget] = useState<{ id: string; name: string } | null>(null);
  const [reportReason, setReportReason] = useState('unsportsmanlike');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (!roomCode) return;
    let active = true;
    // Cancel any deferred StrictMode unmount leave before joining
    const leaveKey = '__playverse_leave_timer__';
    const win = window as unknown as Record<string, number | undefined>;
    if (win[leaveKey]) {
      window.clearTimeout(win[leaveKey]);
      win[leaveKey] = undefined;
    }
    void realtimeClient.bootstrap().then(() => {
      if (active) realtimeClient.joinRoom(roomCode, false);
    });
    return () => {
      active = false;
      // Defer room:leave briefly so React 18 StrictMode dev remount does not destroy the room
      win[leaveKey] = window.setTimeout(() => {
        win[leaveKey] = undefined;
        realtimeClient.leaveRoom();
      }, 150);
    };
  }, [roomCode]);

  const gameMeta = useMemo(
    () => (room ? getPlayableGameById(room.gameId) : undefined),
    [room?.gameId]
  );

  const inviteUrl =
    typeof window !== 'undefined' && room
      ? `${window.location.origin}/join/${room.code}`
      : `/join/${roomCode}`;

  const copyText = async (text: string, kind: 'code' | 'link') => {
    soundEngine.play('click');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for restricted clipboard contexts
    }
    setCopiedKind(kind);
    pushToast({
      kind: 'success',
      title: kind === 'code' ? `Copied Code ${roomCode}` : 'Copied Invitation Link',
    });
    setTimeout(() => setCopiedKind(null), 1800);
  };

  const openInviteDrawer = async () => {
    setInviteOpen((v) => !v);
    try {
      const res = await apiFetch<{ friends: FriendEntry[] }>('/api/social/friends');
      setFriends(res.friends || []);
    } catch {
      // ignore
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    realtimeClient.send('chat:send', { text: chatInput.trim() });
    setChatInput('');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      await apiFetch('/api/social/report', {
        method: 'POST',
        body: JSON.stringify({
          reportedPlayerId: reportTarget.id,
          roomCode,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      pushToast({
        kind: 'success',
        title: 'Report Submitted',
        message: 'Our moderation team has logged this report.',
      });
      setReportTarget(null);
      setReportDetails('');
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Report Failed',
        message: err instanceof Error ? err.message : 'Unable to submit report.',
      });
    }
  };

  // Error State (Invalid Code / Room Not Found / Full / Already Started / Expired)
  if (roomError) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div
          role="alert"
          data-testid="room-join-error"
          className="rounded-3xl bg-cosmos-900 border border-rose-500/40 p-6 text-center space-y-4 shadow-2xl"
        >
          <div className="inline-block px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-mono font-bold">
            {roomError.code}
          </div>
          <h1 className="text-xl font-black text-white">Cannot Enter Room {roomCode}</h1>
          <p className="text-sm text-slate-300">{roomError.message}</p>

          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            {roomError.code === 'MATCH_ALREADY_STARTED' && (
              <button
                type="button"
                onClick={() => realtimeClient.joinRoom(roomCode, true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-cyan-500 text-cosmos-950 text-xs font-bold"
              >
                <Eye className="w-4 h-4" />
                Join as Spectator
              </button>
            )}
            <Link
              href="/games"
              className="px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold"
            >
              Browse Game Library
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl bg-cosmos-800 text-slate-200 text-xs font-bold border border-white/10"
            >
              Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!room || room.code !== roomCode) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-3">
        <div className="text-lg font-bold text-white animate-pulse">
          Connecting to Room {roomCode}...
        </div>
        <p className="text-xs text-slate-400">Synchronizing authoritative lobby state...</p>
      </div>
    );
  }

  const myId = identity?.id || '';
  const amHost = room.hostId === myId;
  const meInPlayers = room.players.find((p) => p.id === myId);
  const canStart = amHost && room.players.length >= (gameMeta?.minPlayers ?? 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Room Bar */}
      <div className="rounded-3xl glass-strong border border-white/15 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-glow-lg">
        <div className="flex flex-wrap items-center gap-4">
          <div className="px-4 py-2.5 rounded-2xl bg-cosmos-950/80 border border-cyan-500/50 shadow-neon-cyan/20">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Room Code
            </div>
            <div
              data-testid="room-code-display"
              className="text-xl sm:text-2xl font-mono font-black tracking-widest text-cyan-300 text-glow-cyan"
            >
              {room.code}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-black text-white text-glow-white">{room.gameTitle}</span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase bg-violet-500/20 text-violet-300 border border-violet-400/30">
                {room.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Players: {room.players.length}/{room.settings.maxPlayers} • Match #{room.matchNumber}
              {room.spectators.length > 0 ? ` • ${room.spectators.length} Spectating` : ''}
            </p>
          </div>
        </div>

        {/* Share & Leave Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="copy-room-code-btn"
            onClick={() => copyText(room.code, 'code')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-cosmos-800 hover:bg-cosmos-700 text-cyan-300 border border-cyan-500/35"
          >
            {copiedKind === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            Copy Code
          </button>

          <button
            type="button"
            data-testid="copy-invite-link-btn"
            onClick={() => copyText(inviteUrl, 'link')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-cosmos-800 hover:bg-cosmos-700 text-white border border-white/15"
          >
            <Share2 className="w-3.5 h-3.5 text-violet-400" />
            Copy Link
          </button>

          <button
            type="button"
            onClick={openInviteDrawer}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-violet-600/25 hover:bg-violet-600/40 text-violet-200 border border-violet-400/35"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Invite Friends
          </button>

          <button
            type="button"
            data-testid="leave-room-btn"
            onClick={() => {
              realtimeClient.leaveRoom();
              router.push('/games');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>
        </div>
      </div>

      {/* Invite Friends Drawer */}
      {inviteOpen && (
        <div className="rounded-2xl bg-cosmos-900 border border-violet-400/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-violet-200">
              Share Link or Invite Online Friends
            </span>
            <span className="text-xs font-mono text-cyan-300 truncate max-w-md">{inviteUrl}</span>
          </div>
          {friends.length === 0 ? (
            <p className="text-xs text-slate-400">
              Copy the code <strong>{room.code}</strong> above or add friends on the Social page to
              send instant in-app invites!
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {friends.map((f) => (
                <button
                  key={f.playerId}
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch('/api/social/invite', {
                        method: 'POST',
                        body: JSON.stringify({
                          friendId: f.playerId,
                          roomCode: room.code,
                        }),
                      });
                      pushToast({
                        kind: 'success',
                        title: `Invited ${f.displayName}`,
                      });
                    } catch (err) {
                      pushToast({
                        kind: 'error',
                        title: 'Invite failed',
                        message: err instanceof Error ? err.message : 'Unable to send invite.',
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-cosmos-950 border border-white/10 text-xs font-semibold text-white hover:border-cyan-400"
                >
                  Invite {f.displayName} {f.isOnline ? '🟢' : '⚪'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MAIN STAGE: WAITING LOBBY vs ACTIVE MATCH vs COMPLETED RESULTS */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* 1. WAITING LOBBY */}
          {room.status === 'waiting' && (
            <div className="rounded-3xl glass border border-white/15 p-6 space-y-6 shadow-glow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-black text-white text-glow-white">
                  Lobby Players ({room.players.length}/{room.settings.maxPlayers})
                </h2>

                {amHost && (
                  <div className="flex flex-wrap items-center gap-2">
                    {room.players.length < room.settings.maxPlayers && (
                      <button
                        type="button"
                        data-testid="add-bot-btn"
                        onClick={() => realtimeClient.send('room:add_bot')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-cosmos-800 hover:bg-cosmos-700 text-emerald-300 border border-emerald-400/35"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        + Practice [BOT]
                      </button>
                    )}
                    {room.players.some((p) => p.isBot) && (
                      <button
                        type="button"
                        onClick={() => realtimeClient.send('room:remove_bot')}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-cosmos-950 text-slate-300 border border-white/10"
                      >
                        - Remove Bot
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Player Cards Grid */}
              <div className="grid sm:grid-cols-2 gap-3">
                {room.players.map((p) => {
                  const isMuted = mutedPlayerIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      data-testid={`lobby-player-${p.id}`}
                      className="flex items-center justify-between p-3.5 rounded-2xl bg-cosmos-950/90 border border-white/10"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        >
                          {p.isBot ? '🤖' : p.displayName.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-white truncate">
                              {p.displayName}
                            </span>
                            {p.isHost && (
                              <span
                                title="Room Host"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                              >
                                <Crown className="w-3 h-3" /> HOST
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span
                              className={
                                !p.connected
                                  ? 'text-amber-400'
                                  : p.isReady
                                    ? 'text-emerald-400 font-semibold'
                                    : 'text-slate-400'
                              }
                            >
                              {!p.connected
                                ? 'Reconnecting...'
                                : p.isReady
                                  ? '● Ready'
                                  : '○ Not Ready'}
                            </span>
                            {p.team && (
                              <span className="px-1.5 rounded bg-cosmos-800 text-cyan-300 font-mono">
                                Team {p.team}
                              </span>
                            )}
                            {!p.isBot && (
                              <span className="text-slate-500 font-mono">{p.pingMs}ms</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Moderation & Kick Controls */}
                      {p.id !== myId && !p.isBot && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title={isMuted ? 'Unmute player' : 'Mute player chat'}
                            onClick={() => toggleMutePlayer(p.id)}
                            className={`p-1.5 rounded-lg border ${
                              isMuted
                                ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                                : 'bg-cosmos-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            <VolumeX className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Block player"
                            onClick={async () => {
                              await apiFetch('/api/social/block', {
                                method: 'POST',
                                body: JSON.stringify({ targetPlayerId: p.id }),
                              });
                              pushToast({ kind: 'info', title: `Blocked ${p.displayName}` });
                            }}
                            className="p-1.5 rounded-lg bg-cosmos-900 border border-white/10 text-slate-400 hover:text-amber-300"
                          >
                            <ShieldBan className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Report abuse"
                            onClick={() => setReportTarget({ id: p.id, name: p.displayName })}
                            className="p-1.5 rounded-lg bg-cosmos-900 border border-white/10 text-slate-400 hover:text-rose-300"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                          {amHost && (
                            <button
                              type="button"
                              title="Remove player from room"
                              data-testid={`kick-player-${p.id}`}
                              onClick={() =>
                                realtimeClient.send('room:kick', { targetPlayerId: p.id })
                              }
                              className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/35 text-rose-300 hover:bg-rose-500/35"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Team Selection if Game Supports Teams */}
              {gameMeta?.supportsTeams && meInPlayers && (
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-cosmos-950/75 border border-white/10 text-xs">
                  <span className="font-bold text-slate-300">Select Squad Team:</span>
                  {(['A', 'B'] as const).map((tm) => (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => realtimeClient.send('room:team', { team: tm })}
                      className={`px-3 py-1.5 rounded-xl font-bold ${
                        meInPlayers.team === tm
                          ? 'bg-cyan-500 text-cosmos-950'
                          : 'bg-cosmos-800 text-slate-300'
                      }`}
                    >
                      Team {tm === 'A' ? 'Alpha' : 'Omega'}
                    </button>
                  ))}
                </div>
              )}

              {/* Host Settings & Game Switcher */}
              <div className="border-t border-white/10 pt-5 space-y-4">
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Switch Game (Same Room)
                    </label>
                    <select
                      disabled={!amHost}
                      data-testid="switch-game-select"
                      value={room.gameId}
                      onChange={(e) =>
                        realtimeClient.send('room:switch_game', { gameId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {PLAYABLE_GAMES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Mode
                    </label>
                    <select
                      disabled={!amHost}
                      value={room.settings.modeId}
                      onChange={(e) =>
                        realtimeClient.send('room:settings', { modeId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {(gameMeta?.modes || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Map / Board
                    </label>
                    <select
                      disabled={!amHost}
                      value={room.settings.mapId}
                      onChange={(e) =>
                        realtimeClient.send('room:settings', { mapId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {(gameMeta?.maps || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Custom Game Settings */}
                {gameMeta && gameMeta.configurableSettings.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-3">
                    {gameMeta.configurableSettings.map((cs) => (
                      <div key={cs.key}>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          {cs.label}
                        </label>
                        <select
                          disabled={!amHost}
                          value={String(room.settings.customOptions[cs.key] ?? cs.defaultValue)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw);
                            const val = Number.isNaN(num) ? raw : num;
                            realtimeClient.send('room:settings', {
                              customOptions: { ...room.settings.customOptions, [cs.key]: val },
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          {(cs.options || []).map((opt) => (
                            <option key={String(opt.value)} value={String(opt.value)}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                {/* Ready & Start Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  {meInPlayers && !amHost && (
                    <button
                      type="button"
                      data-testid="toggle-ready-btn"
                      onClick={() =>
                        realtimeClient.send('room:ready', { ready: !meInPlayers.isReady })
                      }
                      className={`px-5 py-3 rounded-2xl text-sm font-bold ${
                        meInPlayers.isReady
                          ? 'bg-cosmos-800 text-slate-200 border border-white/15'
                          : 'bg-emerald-500 text-cosmos-950'
                      }`}
                    >
                      {meInPlayers.isReady ? 'Ready ✓ (Click to Unready)' : 'Click When Ready'}
                    </button>
                  )}

                  {amHost ? (
                    <div className="flex flex-wrap items-center gap-3 ml-auto">
                      {!canStart && (
                        <span className="text-xs text-amber-300">
                          Waiting for at least {gameMeta?.minPlayers ?? 2} players (share code{' '}
                          <strong>{room.code}</strong> or click <strong>+ Practice [BOT]</strong>)
                        </span>
                      )}
                      <button
                        type="button"
                        data-testid="start-match-btn"
                        disabled={!canStart}
                        onClick={() => realtimeClient.send('room:start')}
                        className="inline-flex items-center gap-2 px-7 py-3 rounded-2xl text-sm font-black bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 disabled:opacity-40 text-white shadow-neon-violet transition-all"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        Start Match
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-cyan-300 font-semibold ml-auto">
                      Waiting for host to launch the match...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. ACTIVE MATCH STAGE */}
          {room.status === 'in_progress' && (
            <div
              data-testid="active-game-stage"
              className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-3 sm:p-5 shadow-2xl"
            >
              <GameStageLoader
                gameId={room.gameId}
                gameState={gameState}
                myPlayerId={myId}
                players={room.players}
              />
            </div>
          )}

          {/* 3. VALIDATED MATCH RESULTS SCREEN */}
          {room.status === 'completed' && (
            <div
              data-testid="match-results-panel"
              className="rounded-3xl bg-cosmos-900/95 border-2 border-violet-500/45 p-6 sm:p-8 space-y-6 shadow-2xl"
            >
              <div className="text-center space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 border border-amber-400/45 flex items-center justify-center text-amber-300">
                  <Trophy className="w-7 h-7" />
                </div>
                <h2
                  data-testid="match-winner-heading"
                  className="text-2xl sm:text-3xl font-black text-white"
                >
                  {matchResults?.isDraw
                    ? 'Match Ended in a Draw!'
                    : matchResults?.winnerNames && matchResults.winnerNames.length > 0
                      ? `${matchResults.winnerNames.join(' & ')} Wins!`
                      : 'Match Complete!'}
                </h2>
                {matchResults && (
                  <p className="text-xs text-slate-400 font-mono">
                    {matchResults.gameTitle} • Duration{' '}
                    {(matchResults.durationMs / 1000).toFixed(1)}s • Server-Validated Result
                  </p>
                )}
              </div>

              {/* Rankings Table */}
              {matchResults && (
                <div className="space-y-2.5">
                  {matchResults.rankings.map((rk) => (
                    <div
                      key={rk.playerId}
                      data-testid={`result-rank-${rk.rank}`}
                      className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border ${
                        rk.isWinner
                          ? 'bg-emerald-500/15 border-emerald-400/50'
                          : 'bg-cosmos-950/85 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-7 h-7 rounded-lg bg-cosmos-800 font-mono font-black text-xs flex items-center justify-center text-amber-300">
                          #{rk.rank}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-white">
                            {rk.displayName} {rk.playerId === myId ? '(You)' : ''}
                          </div>
                          <div className="flex flex-wrap gap-2 text-[11px] text-slate-400 mt-0.5">
                            {Object.entries(rk.stats).map(([k, v]) => (
                              <span key={k}>
                                {k}: <strong className="text-slate-200">{String(v)}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="text-right font-mono">
                        <div className="text-sm font-black text-cyan-300">{rk.score} pts</div>
                        {!rk.isBot && (
                          <div className="text-[11px] text-emerald-300">
                            +{rk.xpEarned} XP{' '}
                            {rk.eloDelta !== 0
                              ? `(${rk.eloDelta > 0 ? '+' : ''}${rk.eloDelta} Elo)`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Newly Unlocked Achievements */}
              {unlockedAchievements.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-400/40 space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Unlocked Achievements
                  </div>
                  {unlockedAchievements.map((a) => (
                    <div key={a.id} className="text-xs text-white">
                      🏆 <strong>{a.title}</strong> — {a.description} (+{a.xpReward} XP)
                    </div>
                  ))}
                </div>
              )}

              {/* Post-Match Actions */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {amHost ? (
                  <>
                    <button
                      type="button"
                      data-testid="rematch-btn"
                      onClick={() => realtimeClient.send('room:rematch')}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-black bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 text-white shadow-neon-violet"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Play Again / Rematch
                    </button>
                    <button
                      type="button"
                      data-testid="return-lobby-btn"
                      onClick={() => realtimeClient.send('room:return_lobby')}
                      className="px-5 py-3 rounded-2xl text-sm font-bold bg-cosmos-800 hover:bg-cosmos-700 text-white border border-white/15"
                    >
                      Configure / Switch Game in Lobby
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-cyan-300 font-semibold">
                    Waiting for host to start a Rematch or return to Lobby...
                  </span>
                )}

                <Link
                  href="/games"
                  data-testid="back-to-library-btn"
                  onClick={() => realtimeClient.leaveRoom()}
                  className="px-5 py-3 rounded-2xl text-sm font-bold bg-cosmos-950 hover:bg-cosmos-800 text-slate-200 border border-white/15"
                >
                  Return to Game Library
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT SIDEBAR: LOBBY & MATCH CHAT */}
        <aside className="lg:col-span-4 rounded-3xl bg-cosmos-900/90 border border-white/15 p-4 flex flex-col h-[480px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">Room Chat</h3>
            </div>
            {amHost && (
              <button
                type="button"
                onClick={() =>
                  realtimeClient.send('room:settings', {
                    chatEnabled: !room.settings.chatEnabled,
                  })
                }
                className="text-[11px] font-semibold text-slate-400 hover:text-white"
              >
                {room.settings.chatEnabled ? 'Disable Chat' : 'Enable Chat'}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs">
            {chatMessages.map((m) => (
              <div
                key={m.id}
                className={
                  m.scope === 'system'
                    ? 'text-[11px] text-cyan-300/85 italic px-2 py-1 rounded bg-cyan-500/5'
                    : 'px-2.5 py-1.5 rounded-xl bg-cosmos-950/80 border border-white/5'
                }
              >
                {m.scope === 'system' ? (
                  <span>{m.text}</span>
                ) : (
                  <>
                    <span className="font-bold mr-1.5" style={{ color: m.senderColor }}>
                      {m.senderName}:
                    </span>
                    <span className="text-slate-200">
                      {m.emote ? `${m.emote} ` : ''}
                      {m.text}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>

          {/* Quick Emotes */}
          <div className="flex items-center justify-between gap-1 py-2 border-t border-white/10">
            {QUICK_EMOTES.map((em) => (
              <button
                key={em}
                type="button"
                disabled={!room.settings.chatEnabled}
                onClick={() => realtimeClient.send('chat:send', { emote: em, text: '' })}
                className="flex-1 py-1 rounded-lg bg-cosmos-950 hover:bg-cosmos-800 text-sm disabled:opacity-40"
              >
                {em}
              </button>
            ))}
          </div>

          {/* Chat Input */}
          <form onSubmit={handleSendChat} className="flex gap-2 pt-1">
            <input
              type="text"
              disabled={!room.settings.chatEnabled}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={240}
              placeholder={room.settings.chatEnabled ? 'Message teammates...' : 'Chat disabled'}
              className="flex-1 px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!room.settings.chatEnabled || !chatInput.trim()}
              className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-cosmos-950 font-bold"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </aside>
      </div>

      {/* Abuse Report Modal */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl bg-cosmos-800 border border-white/15 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-white">Report {reportTarget.name}</h3>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
              >
                <option value="harassment">Chat Harassment / Abuse</option>
                <option value="spam">Spamming Invites or Messages</option>
                <option value="cheating">Suspected Automation / Exploit</option>
                <option value="unsportsmanlike">Intentional Griefing / Stalling</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Additional Details</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-500 text-white"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
