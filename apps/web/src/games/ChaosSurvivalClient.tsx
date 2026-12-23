'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { VirtualJoystick } from '@/components/TouchControls';
import { realtimeClient } from '@/lib/ws-client';

interface ChaosPlayerEntity {
  id: string;
  displayName: string;
  color: string;
  x: number;
  y: number;
  lives: number;
  eliminated: boolean;
  score: number;
  knockouts: number;
  dashReadyAtTs: number;
}

interface ChaosSurvivalState {
  arenaRadius: number;
  baseRadius: number;
  activeModifier: {
    id: string;
    title: string;
    description: string;
  };
  modifierEndsAtTs: number;
  matchEndsAtTs: number;
  bombHolderId: string | null;
  bombExplodesAtTs: number;
  players: ChaosPlayerEntity[];
  orbs: { id: number; x: number; y: number }[];
  finished: boolean;
}

export default function ChaosSurvivalClient({
  state,
  myPlayerId,
}: {
  state: ChaosSurvivalState | null;
  myPlayerId: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestStateRef = useRef<ChaosSurvivalState | null>(state);
  latestStateRef.current = state;

  const interpRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const keysRef = useRef<Set<string>>(new Set());
  const touchMoveRef = useRef({ x: 0, y: 0, active: false });
  const [showTouch, setShowTouch] = useState(false);

  useEffect(() => {
    setShowTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        realtimeClient.sendGameAction('chaos-survival', 'dash');
        return;
      }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }
      keysRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const timer = window.setInterval(() => {
      const st = latestStateRef.current;
      if (!st || st.finished) return;

      let mx = 0;
      let my = 0;
      if (touchMoveRef.current.active) {
        mx = touchMoveRef.current.x;
        my = touchMoveRef.current.y;
      } else {
        const ks = keysRef.current;
        if (ks.has('a') || ks.has('arrowleft')) mx -= 1;
        if (ks.has('d') || ks.has('arrowright')) mx += 1;
        if (ks.has('w') || ks.has('arrowup')) my -= 1;
        if (ks.has('s') || ks.has('arrowdown')) my += 1;
      }

      realtimeClient.sendGameAction('chaos-survival', 'input', { mx, my });
    }, 50);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      if (document.hidden) return;
      const canvas = canvasRef.current;
      const st = latestStateRef.current;
      if (!canvas || !st) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = 760;
      const H = 700;
      const cx = W / 2;
      const cy = H / 2;

      // Abyss Background
      ctx.fillStyle = '#040612';
      ctx.fillRect(0, 0, W, H);

      // Platform Ring
      const isIce = st.activeModifier.id === 'LOW_ICE_FRICTION';
      ctx.beginPath();
      ctx.arc(cx, cy, st.arenaRadius, 0, Math.PI * 2);
      ctx.fillStyle = isIce ? '#0c2d48' : '#111838';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle =
        st.activeModifier.id === 'SHRINKING_RING'
          ? '#f43f5e'
          : isIce
            ? '#38bdf8'
            : '#8b5cf6';
      ctx.stroke();

      // Inner Arena Rings
      ctx.beginPath();
      ctx.arc(cx, cy, st.arenaRadius * 0.55, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Golden Orbs
      for (const orb of st.orbs) {
        ctx.beginPath();
        ctx.arc(cx + orb.x, cy + orb.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Players
      let myScreenPos = { x: cx, y: cy };
      for (const p of st.players) {
        if (p.eliminated) continue;
        const prev = interpRef.current.get(p.id);
        let rx = p.x;
        let ry = p.y;
        if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 160) {
          rx = prev.x + (p.x - prev.x) * 0.35;
          ry = prev.y + (p.y - prev.y) * 0.35;
        }
        interpRef.current.set(p.id, { x: rx, y: ry });

        const sx = cx + rx;
        const sy = cy + ry;
        if (p.id === myPlayerId) myScreenPos = { x: sx, y: sy };

        ctx.beginPath();
        ctx.arc(sx, sy, 18, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.lineWidth = p.id === myPlayerId ? 3.5 : 1.5;
        ctx.strokeStyle = p.id === myPlayerId ? '#ffffff' : '#0f172a';
        ctx.stroke();

        // Hot Bomb Indicator
        if (st.bombHolderId === p.id) {
          const fuseSec = Math.max(0, (st.bombExplodesAtTs - Date.now()) / 1000).toFixed(1);
          ctx.beginPath();
          ctx.arc(sx, sy, 25, 0, Math.PI * 2);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = '#fecaca';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`💣 ${fuseSec}s`, sx, sy - 32);
        }

        // Name + Lives Hearts
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${p.displayName.slice(0, 10)} (${'♥'.repeat(p.lives)})`, sx, sy + 32);
      }

      // Fog Blackout Modifier Mask
      if (st.activeModifier.id === 'FOG_BLACKOUT') {
        const grad = ctx.createRadialGradient(
          myScreenPos.x,
          myScreenPos.y,
          55,
          myScreenPos.x,
          myScreenPos.y,
          175
        );
        grad.addColorStop(0, 'rgba(2, 6, 23, 0)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0.94)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [myPlayerId]);

  if (!state) return <div className="p-8 text-center text-slate-400">Summoning Sky Void...</div>;

  const me = state.players.find((p) => p.id === myPlayerId);
  const matchSec = Math.max(0, Math.ceil((state.matchEndsAtTs - Date.now()) / 1000));
  const modSec = Math.max(0, Math.ceil((state.modifierEndsAtTs - Date.now()) / 1000));

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col gap-3 py-2 px-2 select-none">
      {/* Active Chaos Modifier Alert Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-orange-500/20 via-violet-600/25 to-pink-500/20 border border-orange-400/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Flame className="w-5 h-5 text-orange-400 shrink-0" />
          <div>
            <div className="text-sm font-black text-white tracking-wide">
              {state.activeModifier.title}{' '}
              <span className="text-xs font-mono text-orange-300">({modSec}s)</span>
            </div>
            <div className="text-xs text-slate-200">{state.activeModifier.description}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          {me && (
            <span className="text-emerald-300 font-bold">
              Score {me.score} | Lives {me.lives}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-lg bg-cosmos-950 text-cyan-300 font-bold">
            {matchSec}s
          </span>
        </div>
      </div>

      {/* Arena Canvas */}
      <div className="relative w-full max-w-[680px] mx-auto aspect-[76/70] rounded-3xl overflow-hidden border-2 border-orange-400/35 shadow-2xl bg-cosmos-950">
        <canvas ref={canvasRef} width={760} height={700} className="w-full h-full block" />

        <div className="absolute top-3 left-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => realtimeClient.sendGameAction('chaos-survival', 'dash')}
            className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-cosmos-950 text-xs font-black shadow-lg"
          >
            DASH-SHOVE (SPACE)
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowTouch((v) => !v)}
          className="absolute top-3 right-3 px-2 py-1 rounded-md bg-cosmos-900/80 border border-white/15 text-[10px] text-slate-300"
        >
          {showTouch ? 'Hide Touch' : 'Touch Controls'}
        </button>

        {showTouch && (
          <div className="absolute inset-x-4 bottom-4 flex items-end justify-between">
            <VirtualJoystick
              label="Move"
              onChange={(dx, dy, active) => {
                touchMoveRef.current = { x: dx, y: dy, active };
              }}
            />
            <button
              type="button"
              onPointerDown={() => realtimeClient.sendGameAction('chaos-survival', 'dash')}
              className="w-20 h-20 rounded-full bg-orange-500 border-2 border-orange-200 text-cosmos-950 font-black text-sm shadow-xl"
            >
              DASH!
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
