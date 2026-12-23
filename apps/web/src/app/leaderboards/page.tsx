'use client';

import React, { useEffect, useState } from 'react';
import { Award, Trophy, Users } from 'lucide-react';
import { PLAYABLE_GAMES } from '@playverse/game-registry';
import type { DailyChallenge, LeaderboardRow } from '@playverse/shared-types';
import { apiFetch } from '@/lib/api';

export default function LeaderboardsPage() {
  const [gameId, setGameId] = useState('global');
  const [scope, setScope] = useState<'all' | 'friends'>('all');
  const [entries, setEntries] = useState<LeaderboardRow[]>([]);
  const [challenges, setChallenges] = useState<DailyChallenge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ entries: LeaderboardRow[]; dailyChallenges: DailyChallenge[] }>(
      `/api/leaderboards?gameId=${encodeURIComponent(gameId)}&scope=${scope}`
    )
      .then((res) => {
        setEntries(res.entries || []);
        setChallenges(res.dailyChallenges || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [gameId, scope]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-400" />
            Competitive Leaderboards
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Rankings calculated from server-validated match outcomes and Elo skill ratings.
          </p>
        </div>

        {/* Scope Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              scope === 'all'
                ? 'bg-violet-600 text-white shadow-neon-violet'
                : 'bg-cosmos-900 text-slate-300 border border-white/10'
            }`}
          >
            Global Rankings
          </button>
          <button
            type="button"
            onClick={() => setScope('friends')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold ${
              scope === 'friends'
                ? 'bg-cyan-500 text-cosmos-950'
                : 'bg-cosmos-900 text-slate-300 border border-white/10'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Friends Only
          </button>
        </div>
      </div>

      {/* Game Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setGameId('global')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
            gameId === 'global'
              ? 'bg-amber-400 text-cosmos-950'
              : 'bg-cosmos-900 text-slate-300 border border-white/10'
          }`}
        >
          Universe Overall
        </button>
        {PLAYABLE_GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGameId(g.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              gameId === g.id
                ? 'bg-violet-600 text-white'
                : 'bg-cosmos-900 text-slate-300 border border-white/10'
            }`}
          >
            {g.title}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Table */}
        <div className="lg:col-span-8 rounded-3xl bg-cosmos-900/90 border border-white/15 overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">Loading rankings...</div>
          ) : entries.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="text-base font-bold text-white">No Ranked Entries Yet</div>
              <p className="text-xs text-slate-400">
                Play a match to record validated scores and Elo ratings on this board!
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-cosmos-950/90 text-slate-400 uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Rank</th>
                  <th className="py-3.5 px-4">Player</th>
                  <th className="py-3.5 px-4">Level</th>
                  <th className="py-3.5 px-4">W / Played</th>
                  <th className="py-3.5 px-4">Score</th>
                  <th className="py-3.5 px-4 text-right">Elo Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {entries.map((row) => (
                  <tr key={row.playerId} className="hover:bg-white/5">
                    <td className="py-3 px-4 font-mono font-black text-amber-300">#{row.rank}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs"
                          style={{ backgroundColor: row.avatarColor }}
                        >
                          {row.displayName.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="font-bold text-white">{row.displayName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-violet-300 font-semibold">Lv.{row.level}</td>
                    <td className="py-3 px-4 font-mono text-slate-300">
                      {row.wins} / {row.matchesPlayed}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-300">{row.score}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-cyan-300">
                      {row.eloRating}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Daily Challenges Sidebar */}
        <div className="lg:col-span-4 rounded-3xl bg-cosmos-900/90 border border-white/15 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Daily &amp; Weekly Challenges</h2>
          </div>
          {challenges.map((dc) => (
            <div
              key={dc.id}
              className="p-3.5 rounded-2xl bg-cosmos-950/85 border border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">{dc.title}</span>
                <span className="font-mono text-amber-300">+{dc.xpReward} XP</span>
              </div>
              <p className="text-xs text-slate-400">{dc.description}</p>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                <span>
                  Progress: {dc.currentValue}/{dc.targetValue}
                </span>
                <span className={dc.completed ? 'text-emerald-400 font-bold' : 'text-cyan-300'}>
                  {dc.completed ? 'COMPLETED ✓' : 'IN PROGRESS'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-cosmos-800 overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, (dc.currentValue / dc.targetValue) * 100)}%` }}
                  className={`h-full ${dc.completed ? 'bg-emerald-400' : 'bg-violet-500'}`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
