'use client';

import React, { useEffect, useState } from 'react';
import { Award, History, Lock, Save, ShieldCheck, Sliders, User } from 'lucide-react';
import type { PlayerIdentity, PlayerProfile, PrivacySettings } from '@playverse/shared-types';
import { apiFetch, getStoredSessionToken, setStoredSessionToken } from '@/lib/api';
import { usePlayverseStore } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';

const AVATAR_PALETTE = [
  '#7c3aed',
  '#06b6d4',
  '#ec4899',
  '#f97316',
  '#10b981',
  '#3b82f6',
  '#eab308',
  '#ef4444',
];

export default function ProfilePage() {
  const identity = usePlayverseStore((s) => s.identity);
  const graphicsQuality = usePlayverseStore((s) => s.graphicsQuality);
  const setGraphicsQuality = usePlayverseStore((s) => s.setGraphicsQuality);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [avatarColor, setAvatarColor] = useState('#7c3aed');
  const [bio, setBio] = useState('');
  const [allowInvitesFrom, setAllowInvitesFrom] =
    useState<PrivacySettings['allowInvitesFrom']>('everyone');
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [showMatchHistory, setShowMatchHistory] = useState(true);

  // Auth Upgrade / Login Form
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const loadProfile = async () => {
    try {
      const res = await apiFetch<{ profile: PlayerProfile }>('/api/profile');
      if (res.profile) {
        setProfile(res.profile);
        setDisplayName(res.profile.displayName);
        setAvatarColor(res.profile.avatarColor);
        setBio(res.profile.bio || '');
        setAllowInvitesFrom(res.profile.privacy.allowInvitesFrom);
        setShowOnlineStatus(res.profile.privacy.showOnlineStatus);
        setShowMatchHistory(res.profile.privacy.showMatchHistory);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadProfile();
  }, [identity?.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ profile: PlayerProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          avatarColor,
          bio,
          privacy: {
            allowInvitesFrom,
            showOnlineStatus,
            showMatchHistory,
          },
        }),
      });
      if (res.profile) {
        setProfile(res.profile);
        const tok = getStoredSessionToken();
        if (tok) {
          usePlayverseStore.getState().setSession(res.profile, tok);
        }
      }
      pushToast({ kind: 'success', title: 'Profile updated!' });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Unable to save.',
      });
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const endpoint = authTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await apiFetch<{ sessionToken: string; identity: PlayerIdentity }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          displayName: displayName || username,
        }),
      });
      setStoredSessionToken(res.sessionToken);
      realtimeClient.reauthenticateWithNewToken(res.sessionToken, res.identity);
      setPassword('');
      pushToast({
        kind: 'success',
        title:
          authTab === 'register'
            ? 'Guest upgraded to Persistent Account!'
            : `Welcome back, ${res.identity.displayName}!`,
      });
      await loadProfile();
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Account Error',
        message: err instanceof Error ? err.message : 'Check username and password.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const currentLevel = profile?.level || 1;
  const currentXp = profile?.xp || 0;
  const levelFloorXp = (currentLevel - 1) * (currentLevel - 1) * 100;
  const nextLevelXp = currentLevel * currentLevel * 100;
  const levelSpan = Math.max(100, nextLevelXp - levelFloorXp);
  const xpInCurrentLevel = Math.max(0, Math.min(250, Math.round(((currentXp - levelFloorXp) / levelSpan) * 250)));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header Banner */}
      <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center text-white font-black text-2xl shadow-lg"
            style={{ backgroundColor: avatarColor }}
          >
            {(displayName || 'P').slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                {profile?.displayName || identity?.displayName || 'Loading...'}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  profile?.isGuest !== false
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                }`}
              >
                {profile?.isGuest !== false ? 'Guest Session' : 'Verified Account'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              @{profile?.username || identity?.username} • Level {profile?.level || 1} (
              {profile?.xp || 0} Total XP • {profile?.eloRating || 1200} Elo)
            </p>
            <div className="w-56 h-2 rounded-full bg-cosmos-950 border border-white/10 overflow-hidden mt-2">
              <div
                style={{ width: `${(xpInCurrentLevel / 250) * 100}%` }}
                className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
              />
            </div>
          </div>
        </div>

        {/* Overall Stat Summary */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="px-4 py-2.5 rounded-2xl bg-cosmos-950 border border-white/10">
            <div className="text-[11px] text-slate-400">Matches</div>
            <div className="text-lg font-black text-white font-mono">
              {profile?.statsSummary.matchesPlayed || 0}
            </div>
          </div>
          <div className="px-4 py-2.5 rounded-2xl bg-cosmos-950 border border-white/10">
            <div className="text-[11px] text-slate-400">Wins</div>
            <div className="text-lg font-black text-emerald-400 font-mono">
              {profile?.statsSummary.wins || 0}
            </div>
          </div>
          <div className="px-4 py-2.5 rounded-2xl bg-cosmos-950 border border-white/10">
            <div className="text-[11px] text-slate-400">Win Rate</div>
            <div className="text-lg font-black text-cyan-300 font-mono">
              {profile?.statsSummary.winRate || 0}%
            </div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Customization, Privacy, Graphics & Account */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <User className="w-4 h-4 text-violet-400" />
              Profile &amp; Privacy Settings
            </h2>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Display Name</label>
              <input
                type="text"
                maxLength={24}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Avatar Neon Accent</label>
              <div className="flex flex-wrap gap-2">
                {AVATAR_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Color ${col}`}
                    onClick={() => setAvatarColor(col)}
                    className={`w-8 h-8 rounded-xl border-2 transition-transform ${
                      avatarColor === col ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Bio</label>
              <textarea
                rows={2}
                maxLength={180}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Favorite games, playstyle, or motto..."
                className="w-full px-3.5 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Allow Game Invites From</label>
                <select
                  value={allowInvitesFrom}
                  onChange={(e) =>
                    setAllowInvitesFrom(e.target.value as PrivacySettings['allowInvitesFrom'])
                  }
                  className="w-full px-3 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
                >
                  <option value="everyone">Everyone</option>
                  <option value="friends">Friends Only</option>
                  <option value="nobody">Nobody</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showOnlineStatus}
                    onChange={(e) => setShowOnlineStatus(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Show Online Presence
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMatchHistory}
                    onChange={(e) => setShowMatchHistory(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Public Match History
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
            >
              <Save className="w-4 h-4" />
              Save Profile Settings
            </button>
          </form>

          {/* Adaptive Graphics Settings */}
          <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              3D &amp; Canvas Graphics Quality
            </h2>
            <p className="text-xs text-slate-400">
              Controls resolution scaling, shadow buffers, and Three.js geometry detail across 3D
              WebGL games.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setGraphicsQuality(q)}
                  className={`py-2 rounded-xl text-xs font-bold uppercase ${
                    graphicsQuality === q
                      ? 'bg-cyan-500 text-cosmos-950'
                      : 'bg-cosmos-950 text-slate-300 border border-white/10'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Account Upgrade / Switch */}
          <form
            onSubmit={handleAccountSubmit}
            className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                {profile?.isGuest !== false ? (
                  <Lock className="w-4 h-4 text-amber-400" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                )}
                {profile?.isGuest !== false ? 'Save Progress Permanently' : 'Switch Account'}
              </h2>
              <div className="flex gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    authTab === 'register' ? 'bg-violet-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    authTab === 'login' ? 'bg-cyan-500 text-cosmos-950' : 'text-slate-400'
                  }`}
                >
                  Sign In
                </button>
              </div>
            </div>

            <input
              type="text"
              required
              minLength={3}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username (letters, numbers, _)"
              className="w-full px-3.5 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 characters, scrypt hashed)"
              className="w-full px-3.5 py-2 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white"
            />
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-cosmos-950 text-xs font-black"
            >
              {authTab === 'register'
                ? 'Upgrade Current Guest to Permanent Account'
                : 'Sign In to Existing Account'}
            </button>
          </form>
        </div>

        {/* Right Column: Achievements & Match History */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              Achievements ({profile?.achievements.filter((a) => a.unlockedAt).length || 0}/
              {profile?.achievements.length || 0})
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {(profile?.achievements || []).map((a) => (
                <div
                  key={a.id}
                  className={`p-3.5 rounded-2xl border ${
                    a.unlockedAt
                      ? 'bg-amber-500/10 border-amber-400/40'
                      : 'bg-cosmos-950/60 border-white/5 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">🏆 {a.title}</span>
                    <span className="font-mono text-amber-300">+{a.xpReward} XP</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{a.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-6 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <History className="w-5 h-5 text-cyan-400" />
              Recent Validated Match History
            </h2>
            {!profile || profile.recentMatches.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center bg-cosmos-950/60 rounded-2xl">
                No completed matches yet. Jump into a room to record your first game!
              </p>
            ) : (
              <div className="space-y-2.5">
                {profile.recentMatches.map((m) => {
                  const myRow = m.rankings.find((r) => r.playerId === profile.id);
                  return (
                    <div
                      key={m.matchId}
                      className="flex items-center justify-between p-3.5 rounded-2xl bg-cosmos-950/85 border border-white/10 text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">{m.gameTitle}</div>
                        <div className="text-slate-400 font-mono">
                          Room {m.roomCode} • {(m.durationMs / 1000).toFixed(0)}s
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div
                          className={`font-bold ${
                            m.isDraw
                              ? 'text-slate-300'
                              : myRow?.isWinner
                                ? 'text-emerald-400'
                                : 'text-rose-300'
                          }`}
                        >
                          {m.isDraw
                            ? 'DRAW'
                            : myRow?.isWinner
                              ? `VICTORY (#${myRow.rank})`
                              : `RANK #${myRow?.rank ?? '-'}`}
                        </div>
                        <div className="text-cyan-300">
                          {myRow?.score ?? 0} pts • +{myRow?.xpEarned ?? 0} XP
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
