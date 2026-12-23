'use client';

import React, { useEffect, useRef, useState } from 'react';
import { VirtualJoystick } from '@/components/TouchControls';
import { realtimeClient } from '@/lib/ws-client';
import { soundEngine } from '@/lib/audio';

interface LocalPredictedPlayer {
  x: number;
  y: number;
  aim: number;
  initialized: boolean;
  lastShootTs: number;
}

interface LocalTracer {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

function checkObstacleCollision(
  cx: number,
  cy: number,
  radius: number,
  obstacles: { x: number; y: number; w: number; h: number }[]
): boolean {
  for (const ob of obstacles) {
    const closestX = Math.max(ob.x, Math.min(cx, ob.x + ob.w));
    const closestY = Math.max(ob.y, Math.min(cy, ob.y + ob.h));
    if (Math.hypot(cx - closestX, cy - closestY) < radius) return true;
  }
  return false;
}

interface ShooterPlayerEntity {
  id: string;
  displayName: string;
  color: string;
  team: 'A' | 'B' | null;
  x: number;
  y: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  shield: number;
  weaponId: 'pulse' | 'scatter' | 'rail';
  ammo: number;
  maxAmmo: number;
  reloadingUntilTs: number;
  overdriveUntilTs: number;
  alive: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
}

interface PixelShooterState {
  arenaWidth: number;
  arenaHeight: number;
  mapId: string;
  modeId: string;
  scoreLimit: number;
  wave: number;
  teamScores: { A: number; B: number };
  endsAtTs: number;
  obstacles: { x: number; y: number; w: number; h: number }[];
  players: ShooterPlayerEntity[];
  bullets: { id: number; x: number; y: number; color: string }[];
  pickups: { id: number; kind: 'medkit' | 'shield' | 'overdrive'; x: number; y: number; active: boolean }[];
  drones: { id: number; x: number; y: number; hp: number; maxHp: number }[];
  finished: boolean;
}

export default function PixelShooterClient({
  state,
  myPlayerId,
}: {
  state: PixelShooterState | null;
  myPlayerId: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestStateRef = useRef<PixelShooterState | null>(state);
  latestStateRef.current = state;

  // Interpolated render positions map (reused across frames—no GC allocations in loop!)
  const renderPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const localPredRef = useRef<LocalPredictedPlayer>({
    x: 500,
    y: 350,
    aim: 0,
    initialized: false,
    lastShootTs: 0,
  });
  const localTracersRef = useRef<LocalTracer[]>([]);
  const lastFrameTsRef = useRef<number>(Date.now());

  const keysRef = useRef<Set<string>>(new Set());
  const mouseWorldRef = useRef({ x: 500, y: 350, down: false });
  const touchMoveRef = useRef({ x: 0, y: 0, active: false });
  const touchAimRef = useRef({ x: 0, y: 0, active: false });
  const [showTouch, setShowTouch] = useState(false);

  useEffect(() => {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setShowTouch(isTouch);
  }, []);

  // Keyboard & Input 20Hz sender
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      keysRef.current.add(k);
      if (k === 'r') realtimeClient.sendGameAction('pixel-shooter', 'reload');
      if (k === '1') realtimeClient.sendGameAction('pixel-shooter', 'switch_weapon', { weaponId: 'pulse' });
      if (k === '2') realtimeClient.sendGameAction('pixel-shooter', 'switch_weapon', { weaponId: 'scatter' });
      if (k === '3') realtimeClient.sendGameAction('pixel-shooter', 'switch_weapon', { weaponId: 'rail' });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      keysRef.current.clear();
      mouseWorldRef.current.down = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const inputTimer = window.setInterval(() => {
      const st = latestStateRef.current;
      if (!st || st.finished) return;
      const me = st.players.find((p) => p.id === myPlayerId);
      if (!me) return;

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

      // Compute aim relative to client-predicted position for razor-sharp accuracy
      const pred = localPredRef.current;
      let aim = me.aimAngle;
      let shooting = mouseWorldRef.current.down;
      if (touchAimRef.current.active) {
        aim = Math.atan2(touchAimRef.current.y, touchAimRef.current.x);
        shooting = Math.hypot(touchAimRef.current.x, touchAimRef.current.y) > 0.25;
      } else {
        aim = Math.atan2(mouseWorldRef.current.y - pred.y, mouseWorldRef.current.x - pred.x);
      }

      realtimeClient.sendGameAction('pixel-shooter', 'input', {
        mx,
        my,
        aim: Number(aim.toFixed(3)),
        shooting,
      });
    }, 50);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.clearInterval(inputTimer);
    };
  }, [myPlayerId]);

  // 60fps Canvas Render Loop with smooth entity interpolation
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      rafId = window.requestAnimationFrame(renderFrame);
      if (document.hidden) return;
      const canvas = canvasRef.current;
      const st = latestStateRef.current;
      if (!canvas || !st) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const now = Date.now();
      const dt = Math.min(0.05, Math.max(0.008, (now - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = now;

      // Update Local Player Prediction & Server Reconciliation (Zero Latency Input)
      const me = st.players.find((p) => p.id === myPlayerId);
      if (me && me.alive) {
        const pred = localPredRef.current;
        if (!pred.initialized) {
          pred.x = me.x;
          pred.y = me.y;
          pred.aim = me.aimAngle;
          pred.initialized = true;
        }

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
        const mag = Math.hypot(mx, my);
        if (mag > 1) {
          mx /= mag;
          my /= mag;
        }

        let aim = pred.aim;
        if (touchAimRef.current.active) {
          aim = Math.atan2(touchAimRef.current.y, touchAimRef.current.x);
        } else {
          aim = Math.atan2(mouseWorldRef.current.y - pred.y, mouseWorldRef.current.x - pred.x);
        }
        pred.aim = aim;

        // Apply local velocity at 60fps
        const speed = now < me.overdriveUntilTs ? 315 : 245;
        const nextX = Math.max(22, Math.min(st.arenaWidth - 22, pred.x + mx * speed * dt));
        if (!checkObstacleCollision(nextX, pred.y, 18, st.obstacles)) {
          pred.x = nextX;
        }
        const nextY = Math.max(22, Math.min(st.arenaHeight - 22, pred.y + my * speed * dt));
        if (!checkObstacleCollision(pred.x, nextY, 18, st.obstacles)) {
          pred.y = nextY;
        }

        // Authoritative Server Reconciliation (smooth error decay)
        const errX = me.x - pred.x;
        const errY = me.y - pred.y;
        const errDist = Math.hypot(errX, errY);
        if (errDist > 70) {
          // Hard snap if server respawned or major deviation
          pred.x = me.x;
          pred.y = me.y;
        } else if (errDist > 0.5) {
          pred.x += errX * 0.18;
          pred.y += errY * 0.18;
        }

        // Instant local shooting tracer feedback
        const isShooting = touchAimRef.current.active
          ? Math.hypot(touchAimRef.current.x, touchAimRef.current.y) > 0.25
          : mouseWorldRef.current.down;
        const weaponSpecs: Record<string, { speed: number; interval: number }> = {
          pulse: { speed: 680, interval: 180 },
          scatter: { speed: 560, interval: 550 },
          rail: { speed: 1050, interval: 850 },
        };
        const wSpec = weaponSpecs[me.weaponId] || weaponSpecs.pulse;
        const fireInterval = now < me.overdriveUntilTs ? wSpec.interval * 0.7 : wSpec.interval;

        if (
          isShooting &&
          now >= me.reloadingUntilTs &&
          me.ammo > 0 &&
          now - pred.lastShootTs >= fireInterval
        ) {
          pred.lastShootTs = now;
          soundEngine.play('click');
          localTracersRef.current.push({
            id: Math.random(),
            x: pred.x + Math.cos(aim) * 22,
            y: pred.y + Math.sin(aim) * 22,
            vx: Math.cos(aim) * wSpec.speed,
            vy: Math.sin(aim) * wSpec.speed,
            color: me.color,
            life: 0.22,
          });
        }
      } else if (me && !me.alive) {
        localPredRef.current.initialized = false;
      }

      // Background & Neon Grid
      ctx.fillStyle = '#070b1a';
      ctx.fillRect(0, 0, st.arenaWidth, st.arenaHeight);

      ctx.strokeStyle = 'rgba(139, 92, 246, 0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= st.arenaWidth; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, st.arenaHeight);
        ctx.stroke();
      }
      for (let y = 0; y <= st.arenaHeight; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(st.arenaWidth, y);
        ctx.stroke();
      }

      // Obstacles
      for (const ob of st.obstacles) {
        ctx.fillStyle = '#141d42';
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2;
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);
      }

      // Pickups
      for (const pk of st.pickups) {
        if (!pk.active) continue;
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, 13, 0, Math.PI * 2);
        ctx.fillStyle =
          pk.kind === 'medkit' ? '#10b981' : pk.kind === 'shield' ? '#3b82f6' : '#f97316';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pk.kind === 'medkit' ? '+' : pk.kind === 'shield' ? 'S' : '⚡', pk.x, pk.y + 4);
      }

      // Co-op Drones
      for (const dr of st.drones) {
        ctx.beginPath();
        ctx.arc(dr.x, dr.y, 17, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Update and Draw Local Instant Tracers (Zero Latency Gunplay)
      const survivingTracers: LocalTracer[] = [];
      ctx.save();
      for (const tr of localTracersRef.current) {
        tr.x += tr.vx * dt;
        tr.y += tr.vy * dt;
        tr.life -= dt;
        if (tr.life <= 0 || checkObstacleCollision(tr.x, tr.y, 4, st.obstacles)) continue;
        survivingTracers.push(tr);

        ctx.strokeStyle = tr.color;
        ctx.lineWidth = 3;
        ctx.shadowColor = tr.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(tr.x - (tr.vx * 0.02), tr.y - (tr.vy * 0.02));
        ctx.lineTo(tr.x, tr.y);
        ctx.stroke();
      }
      localTracersRef.current = survivingTracers;
      ctx.restore();

      // Server Bullets
      for (const b of st.bullets) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = b.color || '#22d3ee';
        ctx.fill();
      }

      // Players (with client-side prediction for local, smooth interpolation for opponents)
      for (const p of st.players) {
        if (!p.alive) continue;
        const isMe = p.id === myPlayerId;
        let rx: number;
        let ry: number;
        let rAim: number;

        if (isMe && localPredRef.current.initialized) {
          rx = localPredRef.current.x;
          ry = localPredRef.current.y;
          rAim = localPredRef.current.aim;
        } else {
          const prev = renderPosRef.current.get(p.id);
          rx = p.x;
          ry = p.y;
          if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 180) {
            rx = prev.x + (p.x - prev.x) * 0.35;
            ry = prev.y + (p.y - prev.y) * 0.35;
          }
          renderPosRef.current.set(p.id, { x: rx, y: ry });
          rAim = p.aimAngle;
        }

        // Aim barrel
        ctx.strokeStyle = isMe ? '#38bdf8' : '#e2e8f0';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + Math.cos(rAim) * 26, ry + Math.sin(rAim) * 26);
        ctx.stroke();

        // Operator Circle
        ctx.beginPath();
        ctx.arc(rx, ry, 18, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.lineWidth = isMe ? 3 : 1.5;
        ctx.strokeStyle = isMe ? '#ffffff' : '#0f172a';
        ctx.stroke();

        // Muzzle flash ring if local player just fired
        if (isMe && now - localPredRef.current.lastShootTs < 55) {
          ctx.beginPath();
          ctx.arc(rx + Math.cos(rAim) * 26, ry + Math.sin(rAim) * 26, 6, 0, Math.PI * 2);
          ctx.fillStyle = '#fef08a';
          ctx.fill();
        }

        // Shield Halo
        if (p.shield > 0) {
          ctx.beginPath();
          ctx.arc(rx, ry, 22, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // HP bar & Name
        ctx.fillStyle = 'rgba(15,23,42,0.85)';
        ctx.fillRect(rx - 22, ry - 33, 44, 6);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(rx - 22, ry - 33, 44 * Math.max(0, p.hp / p.maxHp), 6);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.displayName.slice(0, 12), rx, ry - 38);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [myPlayerId]);

  if (!state) return <div className="p-8 text-center text-slate-400">Loading Pixel Citadel...</div>;

  const me = state.players.find((p) => p.id === myPlayerId);
  const secLeft = Math.max(0, Math.ceil((state.endsAtTs - Date.now()) / 1000));

  const updateMouseCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = state.arenaWidth / rect.width;
    const scaleY = state.arenaHeight / rect.height;
    mouseWorldRef.current.x = (e.clientX - rect.left) * scaleX;
    mouseWorldRef.current.y = (e.clientY - rect.top) * scaleY;
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-3 py-2 px-2 select-none">
      {/* Top Tactical HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl glass-strong border border-white/12 shadow-glow-lg text-xs">
        <div className="flex items-center gap-3">
          <span className="font-bold text-pink-400 uppercase text-glow-violet px-2.5 py-1 rounded-lg bg-pink-500/10 border border-pink-500/20">
            {state.modeId}
          </span>
          {state.modeId === 'coop-survival' && (
            <span className="font-mono text-amber-300 font-bold text-glow-white">Wave {state.wave}/5</span>
          )}
          {state.modeId === 'tdm' && (
            <span className="font-mono text-white">
              Alpha <strong className="text-cyan-300 text-glow-cyan">{state.teamScores.A}</strong> —{' '}
              <strong className="text-pink-400 text-glow-violet">{state.teamScores.B}</strong> Omega
            </span>
          )}
          {me && (
            <span className="font-mono text-emerald-300 font-bold text-glow-cyan">
              HP {Math.round(me.hp)} | Ammo {me.ammo}/{me.maxAmmo} | K/D {me.kills}/{me.deaths}
            </span>
          )}
        </div>

        {/* Weapon Selector */}
        <div className="flex items-center gap-1.5">
          {(['pulse', 'scatter', 'rail'] as const).map((wid, i) => (
            <button
              key={wid}
              type="button"
              onClick={() =>
                realtimeClient.sendGameAction('pixel-shooter', 'switch_weapon', { weaponId: wid })
              }
              className={`px-3 py-1.5 rounded-xl font-bold capitalize border transition-all ${
                me?.weaponId === wid
                  ? 'bg-gradient-to-r from-violet-600 to-cyan-600 border-violet-400 text-white shadow-neon-violet'
                  : 'bg-cosmos-950/80 hover:bg-cosmos-900 border-white/10 text-slate-300'
              }`}
            >
              {i + 1}. {wid}
            </button>
          ))}
          <button
            type="button"
            onClick={() => realtimeClient.sendGameAction('pixel-shooter', 'reload')}
            className="px-3 py-1.5 rounded-xl bg-cosmos-800/80 hover:bg-cosmos-700 border border-cyan-500/35 text-cyan-300 font-bold transition-all hover:shadow-neon-cyan/20"
          >
            Reload (R)
          </button>
          <span className="px-3 py-1.5 rounded-xl bg-cosmos-950/90 font-mono font-bold text-white border border-white/10">
            {secLeft}s
          </span>
        </div>
      </div>

      {/* Arena Canvas */}
      <div className="relative w-full aspect-[10/7] rounded-3xl overflow-hidden border-2 border-violet-500/40 shadow-glow-lg bg-cosmos-950">
        <canvas
          ref={canvasRef}
          width={state.arenaWidth}
          height={state.arenaHeight}
          onPointerMove={updateMouseCoords}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') {
              updateMouseCoords(e);
              e.currentTarget.setPointerCapture(e.pointerId);
              mouseWorldRef.current.down = true;
            }
          }}
          onPointerUp={() => {
            mouseWorldRef.current.down = false;
          }}
          onPointerCancel={() => {
            mouseWorldRef.current.down = false;
          }}
          onLostPointerCapture={() => {
            mouseWorldRef.current.down = false;
          }}
          className="w-full h-full block cursor-crosshair"
        />

        {/* Optional Toggle + Mobile Virtual Dual Joysticks */}
        <button
          type="button"
          onClick={() => setShowTouch((v) => !v)}
          className="absolute top-2 right-2 px-2 py-1 rounded-md bg-cosmos-900/80 border border-white/15 text-[10px] text-slate-300"
        >
          {showTouch ? 'Hide Touch Sticks' : 'Touch Controls'}
        </button>

        {showTouch && (
          <div className="absolute inset-x-4 bottom-3 flex items-end justify-between pointer-events-auto">
            <VirtualJoystick
              label="Move"
              onChange={(dx, dy, active) => {
                touchMoveRef.current = { x: dx, y: dy, active };
              }}
            />
            <VirtualJoystick
              label="Aim & Fire"
              onChange={(dx, dy, active) => {
                touchAimRef.current = { x: dx, y: dy, active };
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
