import { performance } from 'node:perf_hooks';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export interface TrackPoint2D {
  x: number;
  z: number;
}

function buildTrackWaypoints(trackId: string): TrackPoint2D[] {
  const pts: TrackPoint2D[] = [];
  const count = 24;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    if (trackId === 'nebula-loop') {
      // Technical S-curve circuit
      const rx = 105 + Math.sin(t * 2) * 24;
      const rz = 78 + Math.cos(t * 3) * 18;
      pts.push({
        x: Number((Math.cos(t) * rx).toFixed(2)),
        z: Number((Math.sin(t) * rz).toFixed(2)),
      });
    } else {
      // Hyperion high-speed oval with chicane
      const rx = 115;
      const rz = 72 + Math.sin(t * 2) * 14;
      pts.push({
        x: Number((Math.cos(t) * rx).toFixed(2)),
        z: Number((Math.sin(t) * rz).toFixed(2)),
      });
    }
  }
  return pts;
}

export interface KartEntity {
  id: string;
  displayName: string;
  color: string;
  x: number;
  z: number;
  heading: number; // radians, 0 = +X, PI/2 = +Z
  speed: number;
  drifting: boolean;
  driftCharge: number; // 0..100
  boostActive: boolean;
  boostUntilTs: number;
  lap: number;
  nextCheckpointIdx: number; // index into checkpointWaypoints (0..5)
  checkpointsClearedTotal: number;
  position: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface NeonKartPublicState {
  phase: 'countdown' | 'racing' | 'finished';
  trackId: string;
  trackHalfWidth: number;
  totalLaps: number;
  waypoints: TrackPoint2D[];
  checkpointWaypointIndices: number[];
  boostPads: TrackPoint2D[];
  countdownEndsTs: number;
  raceEndsTs: number;
  karts: KartEntity[];
  winnerPlayerId: string | null;
  finished: boolean;
}

interface KartInput {
  throttle: number; // -1..1
  steer: number; // -1..1
  drift: boolean;
}

export class NeonKart3DEngine implements ServerGameInstance {
  public readonly gameId = 'neon-kart-3d';
  private readonly trackId: string;
  private readonly trackHalfWidth = 14;
  private readonly totalLaps: number;
  private readonly waypoints: TrackPoint2D[];
  private readonly checkpointWaypointIndices = [4, 8, 12, 16, 20, 0]; // 0 is finish line!
  private readonly boostPads: TrackPoint2D[];
  private karts = new Map<string, KartEntity>();
  private inputs = new Map<string, KartInput>();
  private phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  private countdownEndsTs: number;
  private raceStartedAtMs = 0;
  private raceEndsTs: number;
  private winnerPlayerId: string | null = null;
  private finished = false;
  private tickInterval: NodeJS.Timeout | null = null;
  private lastTickMs = Date.now();

  constructor(private readonly ctx: ServerGameContext) {
    this.trackId = ctx.settings.mapId === 'nebula-loop' ? 'nebula-loop' : 'hyperion-circuit';
    let laps = Number(ctx.settings.customOptions.laps) || 3;
    if (ctx.settings.modeId === 'sprint-2') laps = 2;
    this.totalLaps = Math.max(1, Math.min(5, laps));

    this.waypoints = buildTrackWaypoints(this.trackId);
    this.boostPads = [this.waypoints[2], this.waypoints[10], this.waypoints[18]];

    const now = Date.now();
    this.countdownEndsTs = now + 3000;
    this.raceEndsTs = now + 3000 + 135000;

    const startWp = this.waypoints[0];
    const nextWp = this.waypoints[1];
    const baseHeading = Math.atan2(nextWp.z - startWp.z, nextWp.x - startWp.x);
    const perpX = -Math.sin(baseHeading);
    const perpZ = Math.cos(baseHeading);

    ctx.players.forEach((p, idx) => {
      const lateralOffset = ((idx % 2 === 0 ? -1 : 1) * 4.2);
      const backOffset = Math.floor(idx / 2) * 6.5;
      const kx = startWp.x - Math.cos(baseHeading) * backOffset + perpX * lateralOffset;
      const kz = startWp.z - Math.sin(baseHeading) * backOffset + perpZ * lateralOffset;

      this.karts.set(p.id, {
        id: p.id,
        displayName: p.displayName,
        color: p.avatarColor,
        x: Number(kx.toFixed(2)),
        z: Number(kz.toFixed(2)),
        heading: baseHeading,
        speed: 0,
        drifting: false,
        driftCharge: 0,
        boostActive: false,
        boostUntilTs: 0,
        lap: 1,
        nextCheckpointIdx: 0,
        checkpointsClearedTotal: 0,
        position: idx + 1,
        finished: false,
        finishTimeMs: null,
      });
      this.inputs.set(p.id, { throttle: 0, steer: 0, drift: false });
    });
  }

  public start(): void {
    this.lastTickMs = Date.now();
    this.tickInterval = setInterval(() => this.stepSimulation(), 50);
    this.ctx.emitState();
  }

  public getStateForPlayer(): NeonKartPublicState {
    return {
      phase: this.phase,
      trackId: this.trackId,
      trackHalfWidth: this.trackHalfWidth,
      totalLaps: this.totalLaps,
      waypoints: this.waypoints,
      checkpointWaypointIndices: this.checkpointWaypointIndices,
      boostPads: this.boostPads,
      countdownEndsTs: this.countdownEndsTs,
      raceEndsTs: this.raceEndsTs,
      karts: Array.from(this.karts.values()),
      winnerPlayerId: this.winnerPlayerId,
      finished: this.finished,
    };
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.finished) return { ok: false, error: 'Race finished.' };
    if (action !== 'input') return { ok: false, error: 'Unsupported Kart action.' };
    const inp = this.inputs.get(playerId);
    if (!inp) return { ok: false, error: 'Not in race.' };

    const throttle = typeof data.throttle === 'number' && Number.isFinite(data.throttle) ? data.throttle : 0;
    const steer = typeof data.steer === 'number' && Number.isFinite(data.steer) ? data.steer : 0;
    inp.throttle = Math.max(-1, Math.min(1, throttle));
    inp.steer = Math.max(-1, Math.min(1, steer));
    inp.drift = Boolean(data.drift);
    return { ok: true };
  }

  private stepSimulation(): void {
    if (this.finished) return;
    const t0 = performance.now();
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.01, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    if (this.phase === 'countdown') {
      if (now >= this.countdownEndsTs) {
        this.phase = 'racing';
        this.raceStartedAtMs = now;
        this.raceEndsTs = now + 135000;
        this.ctx.emitEvent('kart_go', {});
      } else {
        return;
      }
    }

    if (now >= this.raceEndsTs) {
      this.concludeRace();
      return;
    }

    // Update AI bots
    for (const rp of this.ctx.players) {
      if (rp.isBot) this.updateBotKartInput(rp.id);
    }

    // Physics step per kart
    const kartList = Array.from(this.karts.values());
    for (const k of kartList) {
      if (k.finished) {
        k.speed *= 0.92;
        k.x += Math.cos(k.heading) * k.speed * dt;
        k.z += Math.sin(k.heading) * k.speed * dt;
        continue;
      }

      const inp = this.inputs.get(k.id)!;
      k.boostActive = now < k.boostUntilTs;

      // Drift charging & release turbo
      const wantsDrift = inp.drift && Math.abs(inp.steer) > 0.2 && k.speed > 24;
      if (wantsDrift) {
        k.drifting = true;
        k.driftCharge = Math.min(100, k.driftCharge + 55 * dt);
      } else {
        if (k.drifting && k.driftCharge >= 42) {
          k.boostUntilTs = now + 1350;
          k.boostActive = true;
          this.ctx.emitEvent('drift_boost', { playerId: k.id });
        }
        k.drifting = false;
        k.driftCharge = 0;
      }

      const maxSpeed = k.boostActive ? 74 : 56;
      const accel = k.boostActive ? 68 : 44;

      if (inp.throttle > 0) {
        k.speed += inp.throttle * accel * dt;
      } else if (inp.throttle < 0) {
        k.speed += inp.throttle * 52 * dt;
      } else {
        k.speed *= Math.pow(0.45, dt);
      }

      // Off-track distance check
      const distFromCenterline = this.distanceToTrackSpline(k.x, k.z);
      if (distFromCenterline > this.trackHalfWidth) {
        // Off-road drag + soft pull back toward nearest track point
        k.speed *= Math.pow(0.22, dt);
        if (distFromCenterline > this.trackHalfWidth + 6) {
          const nearest = this.nearestSplinePoint(k.x, k.z);
          const pullAngle = Math.atan2(nearest.z - k.z, nearest.x - k.x);
          k.x += Math.cos(pullAngle) * 10 * dt;
          k.z += Math.sin(pullAngle) * 10 * dt;
        }
      }

      k.speed = Math.max(-20, Math.min(maxSpeed, k.speed));

      // Steering
      const turnRate = k.drifting ? 2.65 : 2.05;
      const speedFactor = Math.min(1, Math.abs(k.speed) / 14);
      const dirSign = k.speed >= -0.5 ? 1 : -1;
      k.heading += inp.steer * turnRate * speedFactor * dirSign * dt;

      k.x = Number((k.x + Math.cos(k.heading) * k.speed * dt).toFixed(2));
      k.z = Number((k.z + Math.sin(k.heading) * k.speed * dt).toFixed(2));

      // Boost pad check
      for (const pad of this.boostPads) {
        if (Math.hypot(k.x - pad.x, k.z - pad.z) < 9.5) {
          if (now >= k.boostUntilTs) {
            this.ctx.emitEvent('pad_boost', { playerId: k.id });
          }
          k.boostUntilTs = now + 1200;
          k.boostActive = true;
          k.speed = Math.max(k.speed, 68);
        }
      }

      // Checkpoint crossing check
      const cpWpIndex = this.checkpointWaypointIndices[k.nextCheckpointIdx];
      const cpPos = this.waypoints[cpWpIndex];
      if (Math.hypot(k.x - cpPos.x, k.z - cpPos.z) < this.trackHalfWidth + 6.5) {
        k.checkpointsClearedTotal += 1;
        if (k.nextCheckpointIdx === this.checkpointWaypointIndices.length - 1) {
          // Crossed finish line after clearing all intermediate checkpoints!
          if (k.lap >= this.totalLaps) {
            k.finished = true;
            k.finishTimeMs = Math.max(500, now - this.raceStartedAtMs);
            if (!this.winnerPlayerId) {
              this.winnerPlayerId = k.id;
              // Shorten race end timer to 15s once winner finishes
              this.raceEndsTs = Math.min(this.raceEndsTs, now + 15000);
            }
            this.ctx.emitEvent('kart_finish', { playerId: k.id, timeMs: k.finishTimeMs });
          } else {
            k.lap += 1;
            k.nextCheckpointIdx = 0;
            this.ctx.emitEvent('kart_lap', { playerId: k.id, lap: k.lap });
          }
        } else {
          k.nextCheckpointIdx += 1;
        }
      }
    }

    // Kart-to-kart bump resolution
    for (let i = 0; i < kartList.length; i++) {
      for (let j = i + 1; j < kartList.length; j++) {
        const a = kartList[i];
        const b = kartList[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 4.2) {
          const overlap = (4.2 - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
        }
      }
    }

    this.recomputePositions(kartList);

    if (kartList.every((k) => k.finished)) {
      this.concludeRace();
      return;
    }

    this.ctx.emitState();
    this.ctx.recordTickDuration?.(performance.now() - t0);
  }

  private recomputePositions(kartList: KartEntity[]): void {
    const scored = kartList.map((k) => {
      const nextWpIdx = this.checkpointWaypointIndices[k.nextCheckpointIdx];
      const nextWp = this.waypoints[nextWpIdx];
      const distToNext = Math.hypot(nextWp.x - k.x, nextWp.z - k.z);
      const progressScore =
        k.finished && k.finishTimeMs !== null
          ? 1_000_000 - k.finishTimeMs
          : k.checkpointsClearedTotal * 1000 - distToNext;
      return { kart: k, progressScore };
    });

    scored.sort((a, b) => b.progressScore - a.progressScore);
    scored.forEach((item, idx) => {
      item.kart.position = idx + 1;
    });
  }

  private updateBotKartInput(botId: string): void {
    const k = this.karts.get(botId);
    const inp = this.inputs.get(botId);
    if (!k || !inp || k.finished) return;

    // Look ahead toward next waypoint along spline
    let closestIdx = 0;
    let bestD = Infinity;
    this.waypoints.forEach((wp, idx) => {
      const d = Math.hypot(wp.x - k.x, wp.z - k.z);
      if (d < bestD) {
        bestD = d;
        closestIdx = idx;
      }
    });
    const targetWp = this.waypoints[(closestIdx + 2) % this.waypoints.length];
    const desiredHeading = Math.atan2(targetWp.z - k.z, targetWp.x - k.x);
    let diff = desiredHeading - k.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    inp.throttle = 0.92;
    inp.steer = Math.max(-1, Math.min(1, diff * 1.8));
    inp.drift = Math.abs(diff) > 0.55 && k.speed > 32;
  }

  private nearestSplinePoint(x: number, z: number): TrackPoint2D {
    let best = this.waypoints[0];
    let bestD = Infinity;
    for (let i = 0; i < this.waypoints.length; i++) {
      const a = this.waypoints[i];
      const b = this.waypoints[(i + 1) % this.waypoints.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) {
        bestD = d;
        best = { x: px, z: pz };
      }
    }
    return best;
  }

  private distanceToTrackSpline(x: number, z: number): number {
    const p = this.nearestSplinePoint(x, z);
    return Math.hypot(x - p.x, z - p.z);
  }

  private concludeRace(): void {
    if (this.finished) return;
    this.finished = true;
    this.phase = 'finished';
    const list = Array.from(this.karts.values());
    this.recomputePositions(list);
    if (!this.winnerPlayerId && list.length > 0) {
      const first = list.find((k) => k.position === 1);
      if (first) this.winnerPlayerId = first.id;
    }
    this.dispose();
    this.ctx.emitEvent('race_over', { winnerId: this.winnerPlayerId });
    this.ctx.emitState();
    this.ctx.onFinish();
  }

  public onPlayerDisconnect(playerId: string): void {
    const inp = this.inputs.get(playerId);
    if (inp) {
      inp.throttle = 0;
      inp.steer = 0;
      inp.drift = false;
    }
  }
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.finished) return null;
    const list = Array.from(this.karts.values()).sort((a, b) => a.position - b.position);
    return {
      isDraw: false,
      rankings: list.map((k) => {
        const isWinner = k.id === this.winnerPlayerId;
        const score = Math.max(25, (list.length - k.position + 1) * 100 + k.checkpointsClearedTotal * 10);
        return {
          playerId: k.id,
          rank: k.position,
          score,
          isWinner,
          stats: {
            Position: `#${k.position}`,
            Laps: `${Math.min(this.totalLaps, k.lap)}/${this.totalLaps}`,
            Time: k.finishTimeMs ? `${(k.finishTimeMs / 1000).toFixed(2)}s` : 'DNF',
          },
        };
      }),
    };
  }

  public dispose(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }
}
