import React from 'react';
import {
  Car,
  CircleDot,
  Crosshair,
  Crown,
  Dices,
  Flame,
  Gamepad2,
  Grid3X3,
  Sparkles,
  Timer,
  Type,
  Zap,
} from 'lucide-react';
import type { GamePluginMetadata } from '@playverse/shared-types';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Grid3X3,
  Dices,
  Crown,
  CircleDot,
  Zap,
  Timer,
  Type,
  Crosshair,
  Car,
  Flame,
  Sparkles,
  Gamepad2,
};

export function GameArtwork({
  game,
  className = 'h-44',
}: {
  game: GamePluginMetadata;
  className?: string;
}) {
  const IconComp = ICON_MAP[game.iconName] || Gamepad2;

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 22% 25%, ${game.accentColor}38, transparent 58%), radial-gradient(circle at 82% 80%, ${game.secondaryColor}35, transparent 60%), linear-gradient(135deg, #090d1f 0%, #111838 100%)`,
      }}
    >
      {/* Subtle shine on hover */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
      />

      {/* Subtle futuristic perspective grid */}
      <svg
        className="absolute inset-0 w-full h-full opacity-25"
        viewBox="0 0 320 180"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={`grid-${game.id}`}
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              stroke={game.accentColor}
              strokeWidth="0.6"
              strokeOpacity="0.45"
            />
          </pattern>
        </defs>
        <rect width="320" height="180" fill={`url(#grid-${game.id})`} />
        <circle cx="265" cy="36" r="52" fill={game.secondaryColor} fillOpacity="0.16" />
        <circle cx="54" cy="148" r="64" fill={game.accentColor} fillOpacity="0.14" />
      </svg>

      {/* Center emblem */}
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-center p-4">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center border border-white/15 shadow-lg backdrop-blur-sm transition-transform duration-300 group-hover:scale-110"
          style={{
            background: `linear-gradient(135deg, ${game.accentColor}30, ${game.secondaryColor}25)`,
            boxShadow: `0 0 28px -6px ${game.accentColor}75`,
          }}
        >
          <span style={{ color: game.accentColor }}>
            <IconComp className="w-8 h-8" />
          </span>
        </div>
      </div>

      {/* Top badges */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wider uppercase bg-cosmos-950/85 text-cyan-300 border border-cyan-500/30">
          {game.dimension}
        </span>
        {game.category === 'original-chaos' && (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wider uppercase bg-orange-500/20 text-orange-300 border border-orange-400/40">
            CHAOS
          </span>
        )}
      </div>

      <div className="absolute top-3 right-3 z-20">
        {game.status === 'playable' ? (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
            LIVE
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-700/60 text-slate-300 border border-slate-500/40">
            PHASE {game.phase} SPEC
          </span>
        )}
      </div>
    </div>
  );
}
