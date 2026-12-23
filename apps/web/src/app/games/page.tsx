'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Filter, Search, Sparkles } from 'lucide-react';
import { filterGames } from '@playverse/game-registry';
import type { GameCategory, GameDifficulty, GameDimension } from '@playverse/shared-types';
import { GameCard } from '@/components/GameCard';
import { apiFetch } from '@/lib/api';

const QUICK_TAG_FILTERS = [
  { id: 'all', label: 'All Playable' },
  { id: 'board', label: 'Board Games' },
  { id: 'shooting', label: 'Shooting' },
  { id: 'racing', label: 'Racing' },
  { id: 'party', label: 'Party Games' },
  { id: 'word', label: 'Word Games' },
  { id: 'brain', label: 'Brain Games' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'survival', label: 'Survival' },
  { id: 'original-chaos', label: 'Original Chaos' },
  { id: 'competitive', label: 'Competitive' },
  { id: 'cooperative', label: 'Cooperative' },
  { id: 'single-player', label: 'Single-Player Practice' },
  { id: 'multiplayer', label: 'Multiplayer' },
];

export default function GameLibraryPage() {
  const [search, setSearch] = useState('');
  const [dimension, setDimension] = useState<GameDimension | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [playerCount, setPlayerCount] = useState<'any' | '1' | '2' | '4+'>('any');
  const [difficulty, setDifficulty] = useState<GameDifficulty | 'all'>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'most-played'>('featured');
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    apiFetch<{ playCounts: Record<string, number> }>('/api/games')
      .then((res) => setPlayCounts(res.playCounts || {}))
      .catch(() => { });
  }, []);

  const games = useMemo(() => {
    const categoryKeys = new Set([
      'board',
      'shooting',
      'racing',
      'social',
      'party',
      'reaction',
      'word',
      'arcade',
      'worlds-3d',
      'original-chaos',
    ]);
    const category: GameCategory | 'all' = categoryKeys.has(tagFilter)
      ? (tagFilter as GameCategory)
      : 'all';
    const tag = category !== 'all' ? 'all' : tagFilter;

    return filterGames({
      search,
      category,
      dimension,
      tag,
      playerCount,
      difficulty,
      sortBy,
      includePlanned: showBlueprint,
      playCounts,
    });
  }, [search, dimension, tagFilter, playerCount, difficulty, sortBy, showBlueprint, playCounts]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white text-glow-white">Game Library</h1>
          <p className="text-sm text-slate-300 mt-1">
            Every playable card launches a real, server-authoritative multiplayer game with private
            room codes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBlueprint((v) => !v)}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${showBlueprint
              ? 'bg-violet-600/30 border-violet-400 text-white shadow-neon-violet'
              : 'glass border-white/10 text-slate-300 hover:text-white hover:border-violet-500/40'
            }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          {showBlueprint
            ? 'Showing All 50 Universe Specs (10 Live + 40 Planned)'
            : 'Inspect Full 50-Game Universe Roadmap'}
        </button>
      </div>

      {/* Search & Controls Panel */}
      <div className="rounded-3xl glass-strong border border-white/12 p-6 space-y-4 shadow-glow-lg">
        <div className="grid md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              data-testid="library-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, genre, rules, or mechanics..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl glass border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 transition-all"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Dimension filter"
              value={dimension}
              onChange={(e) => setDimension(e.target.value as GameDimension | 'all')}
              className="w-full px-3 py-2.5 rounded-xl glass border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="all">2D &amp; 3D</option>
              <option value="2D">2D Only</option>
              <option value="3D">3D WebGL Only</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Player count filter"
              value={playerCount}
              onChange={(e) => setPlayerCount(e.target.value as 'any' | '1' | '2' | '4+')}
              className="w-full px-3 py-2.5 rounded-xl glass border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="any">Any Player Count</option>
              <option value="1">Solo / Practice</option>
              <option value="2">2 Players</option>
              <option value="4+">4+ Players</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <select
              aria-label="Difficulty filter"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as GameDifficulty | 'all')}
              className="w-full px-2.5 py-2.5 rounded-xl glass border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="all">All Diff.</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Sort order"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'featured' | 'newest' | 'most-played')}
              className="w-full px-3 py-2.5 rounded-xl glass border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="featured">Sort: Featured</option>
              <option value="newest">Recently Added</option>
              <option value="most-played">Most Played</option>
            </select>
          </div>
        </div>

        {/* Category & Mode Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
          {QUICK_TAG_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTagFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${tagFilter === f.id
                  ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-neon-violet border border-violet-400/40'
                  : 'glass text-slate-300 hover:bg-cosmos-800 border border-white/8'
                }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results Grid */}
      {games.length === 0 ? (
        <div className="p-12 rounded-3xl bg-cosmos-900/70 border border-white/10 text-center space-y-3">
          <div className="text-base font-bold text-white">No games match those filters</div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setDimension('all');
              setTagFilter('all');
              setPlayerCount('any');
              setDifficulty('all');
            }}
            className="px-4 py-2 rounded-xl bg-cyan-500 text-cosmos-950 text-xs font-bold"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {games.map((game) => (
            <GameCard key={game.id} game={game} playsCount={playCounts[game.id] || 0} />
          ))}
        </div>
      )}
    </div>
  );
}
