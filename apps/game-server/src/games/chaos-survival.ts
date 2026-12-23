import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type ChaosModifierId =
  | 'HOT_BOMB_TAG'
  | 'REVERSE_CONTROLS'
  | 'LOW_ICE_FRICTION'
  | 'SHRINKING_RING'
  | 'HYPER_ORBS'
  | 'FOG_BLACKOUT';

interface ModifierMeta {
  id: ChaosModifierId;
  title: string;
  description: string;
}

const MODIFIERS: ModifierMeta[] = [
  {
    id: 'HOT_BOMB_TAG',
    title: 'HOT BOMB TAG!',
    description: 'Dash-bump someone to pass the bomb before the fuse hits zero!',
  },
  {
    id: 'REVERSE_CONTROLS',
    title: 'INVERTED CONTROLS!',
    description: 'Up is Down and Left is Right — watch the void edge!',
  },
  {
    id: 'LOW_ICE_FRICTION',
    title: 'CRYO ICE FLOOR!',
    description: 'Zero traction & 2× knockback — skate carefully!',
  },
  {
    id: 'SHRINKING_RING',
    title: 'SHRINKING VOID RING!',
    description: 'Platform radius collapses — fight for center ground!',
  },
  {
    id: 'HYPER_ORBS',
    title: 'TURBO CHAOS ORBS!',
    description: '1.5× speed & golden bonus orbs raining onto the arena!',
  },
  {
    id: 'FOG_BLACKOUT',
    title: 'SHADOW BLACKOUT!',
    description: 'Arena lights dim — rely on proximity radar!',
  },
];

export interface ChaosPlayerEntity {
  id: string;
  displayName: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lives: number;
  eliminated: boolean;
  score: number;
  knockouts: number;
  dashReadyAtTs: number;
  lastShovedBy: string | null;
  lastShovedAtTs: number;
}

export interface ChaosOrb {
  id: number;
  x: number;
  y: number;
  points: number;
}

export interface ChaosSurvivalPublicState {
  arenaRadius: number;
  baseRadius: number;
  activeModifier: ModifierMeta;
  modifierEndsAtTs: number;
  matchEndsAtTs: number;
  bombHolderId: string | null;
  bombExplodesAtTs: number;
  players: ChaosPlayerEntity[];
  orbs: ChaosOrb[];
  winnerPlayerId: string | null;
  finished: boolean;
}

interface ChaosInput {
  mx: number;
  my: number;
}

export class ChaosSurvivalEngine implements ServerGameInstance {
  public readonly gameId = 'chaos-survival';
  private readonly baseRadius = 320;
  private arenaRadius = 320;
  private activeModifier: ModifierMeta = MODIFIERS[0];
  private modifierIndex = 0;
  private modifierEndsAtTs = 0;
  private matchEndsAtTs = 0;
  private bombHolderId: string | null = null;
  private bombExplodesAtTs = 0;
  private bombImmuneUntilTs = 0;
  private players = new Map<string, ChaosPlayerEntity>();
  private inputs = new Map<string, ChaosInput>();
  private orbs: ChaosOrb[] = [];
  private nextOrbId = 1;
  private winnerPlayerId: string | null = null;
  private finished = false;
  private tickInterval: NodeJS.Timeout | null = null;
  private lastTickMs = Date.now();
  private survivalSecondAccum = 0;

  constructor(private readonly ctx: ServerGameContext) {
    const startLives = Math.max(1, Math.min(5, Number(ctx.settings.customOptions.lives) || 3));
    const count = Math.max(1, ctx.players.length);

    ctx.players.forEach((p, idx) => {
      const ang = (idx / count) * Math.PI * 2;
      this.players.set(p.id, {
        id: p.id,
        displayName: p.displayName,
        color: p.avatarColor,
        x: Math.cos(ang) * 110,
        y: Math.sin(ang) * 110,
        vx: 0,
        vy: 0,
        lives: startLives,
        eliminated: false,
        score: 0,
        knockouts: 0,
        dashReadyAtTs: 0,
        lastShovedBy: null,
        lastShovedAtTs: 0,
      });
      this.inputs.set(p.id, { mx: 0, my: 0 });
    });
  }

  public start(): void {
    const now = Date.now();
    this.lastTickMs = now;
    this.matchEndsAtTs = now + 72000;
    this.activateNextModifier(now, true);
    this.spawnOrbs(4);
    this.tickInterval = setInterval(() => this.stepSimulation(), 50);
    this.ctx.emitState();
  }

  private activateNextModifier(now: number, initial = false): void {
    if (!initial) {
      this.modifierIndex = (this.modifierIndex + 1) % MODIFIERS.length;
    } else {
      this.modifierIndex = this.ctx.settings.modeId === 'endless-bomb' ? 0 : crypto.randomInt(0, MODIFIERS.length);
    }
    this.activeModifier = MODIFIERS[this.modifierIndex];
    this.modifierEndsAtTs = now + 12000;

    if (this.activeModifier.id === 'HOT_BOMB_TAG' || this.ctx.settings.modeId === 'endless-bomb') {
      this.assignRandomBomb(now);
    } else {
      this.bombHolderId = null;
    }

    if (this.activeModifier.id === 'HYPER_ORBS') {
      this.spawnOrbs(6);
    }

    this.ctx.emitEvent('chaos_modifier', {
      id: this.activeModifier.id,
      title: this.activeModifier.title,
    });
  }

  private assignRandomBomb(now: number): void {
    const alive = Array.from(this.players.values()).filter((p) => !p.eliminated);
    if (alive.length === 0) {
      this.bombHolderId = null;
      return;
    }
    const chosen = alive[crypto.randomInt(0, alive.length)];
    this.bombHolderId = chosen.id;
    this.bombExplodesAtTs = now + 8500;
    this.bombImmuneUntilTs = now + 500;
  }

  private spawnOrbs(count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.orbs.length >= 10) break;
      const r = Math.random() * (this.arenaRadius * 0.72);
      const a = Math.random() * Math.PI * 2;
      this.orbs.push({
        id: this.nextOrbId++,
        x: Math.round(Math.cos(a) * r),
        y: Math.round(Math.sin(a) * r),
        points: 25,
      });
    }
  }

  public getStateForPlayer(): ChaosSurvivalPublicState {
    return {
      arenaRadius: Math.round(this.arenaRadius),
      baseRadius: this.baseRadius,
      activeModifier: this.activeModifier,
      modifierEndsAtTs: this.modifierEndsAtTs,
      matchEndsAtTs: this.matchEndsAtTs,
      bombHolderId: this.bombHolderId,
      bombExplodesAtTs: this.bombExplodesAtTs,
      players: Array.from(this.players.values()).map((p) => ({
        ...p,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
      })),
      orbs: this.orbs,
      winnerPlayerId: this.winnerPlayerId,
      finished: this.finished,
    };
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.finished) return { ok: false, error: 'Match finished.' };
    const ent = this.players.get(playerId);
    const inp = this.inputs.get(playerId);
    if (!ent || !inp || ent.eliminated) return { ok: false, error: 'Eliminated or inactive.' };

    if (action === 'input') {
      let mx = typeof data.mx === 'number' && Number.isFinite(data.mx) ? data.mx : 0;
      let my = typeof data.my === 'number' && Number.isFinite(data.my) ? data.my : 0;
      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }
      inp.mx = mx;
      inp.my = my;
      return { ok: true };
    }

    if (action === 'dash') {
      const now = Date.now();
      if (now < ent.dashReadyAtTs) {
        return { ok: false, error: 'Dash recharging!' };
      }
      ent.dashReadyAtTs = now + 1600;
      const inv = this.activeModifier.id === 'REVERSE_CONTROLS' ? -1 : 1;
      let dx = inp.mx * inv;
      let dy = inp.my * inv;
      const mag = Math.hypot(dx, dy);
      if (mag < 0.1) {
        dx = 1;
        dy = 0;
      } else {
        dx /= mag;
        dy /= mag;
      }
      ent.vx += dx * 390;
      ent.vy += dy * 390;

      // AoE shove nearby opponents
      const knockMult = this.activeModifier.id === 'LOW_ICE_FRICTION' ? 1.65 : 1.0;
      for (const other of this.players.values()) {
        if (other.id === ent.id || other.eliminated) continue;
        const dist = Math.hypot(other.x - ent.x, other.y - ent.y);
        if (dist < 72) {
          const ang = Math.atan2(other.y - ent.y, other.x - ent.x);
          other.vx += Math.cos(ang) * 440 * knockMult;
          other.vy += Math.sin(ang) * 440 * knockMult;
          other.lastShovedBy = ent.id;
          other.lastShovedAtTs = now;
        }
      }
      this.ctx.emitEvent('chaos_dash', { playerId: ent.id });
      return { ok: true };
    }

    return { ok: false, error: 'Unsupported Chaos action.' };
  }

  private stepSimulation(): void {
    if (this.finished) return;
    const t0 = performance.now();
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.01, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    if (now >= this.matchEndsAtTs) {
      this.concludeMatch();
      return;
    }

    if (now >= this.modifierEndsAtTs) {
      this.activateNextModifier(now);
    }

    // Target platform radius
    const targetRadius = this.activeModifier.id === 'SHRINKING_RING' ? 185 : this.baseRadius;
    this.arenaRadius += (targetRadius - this.arenaRadius) * Math.min(1, dt * 2.2);

    // Update bots
    for (const rp of this.ctx.players) {
      if (rp.isBot) this.updateBotChaos(rp.id, now);
    }

    // Bomb detonation check
    if (this.bombHolderId && now >= this.bombExplodesAtTs) {
      const victim = this.players.get(this.bombHolderId);
      if (victim && !victim.eliminated) {
        this.ctx.emitEvent('bomb_explode', { victimId: victim.id });
        // Blast outward + lose a life!
        victim.lives -= 1;
        if (victim.lives <= 0) {
          victim.eliminated = true;
        } else {
          victim.x = 0;
          victim.y = 0;
          victim.vx = 0;
          victim.vy = 0;
        }
      }
      if (this.activeModifier.id === 'HOT_BOMB_TAG' || this.ctx.settings.modeId === 'endless-bomb') {
        this.assignRandomBomb(now);
      } else {
        this.bombHolderId = null;
      }
    }

    const aliveList = Array.from(this.players.values()).filter((p) => !p.eliminated);
    const inv = this.activeModifier.id === 'REVERSE_CONTROLS' ? -1 : 1;
    const isIce = this.activeModifier.id === 'LOW_ICE_FRICTION';
    const isHyper = this.activeModifier.id === 'HYPER_ORBS';

    for (const p of aliveList) {
      const inp = this.inputs.get(p.id)!;
      const accel = isIce ? 420 : isHyper ? 980 : 760;
      const damping = isIce ? 0.96 : 0.82;

      p.vx = p.vx * Math.pow(damping, dt * 20) + inp.mx * inv * accel * dt;
      p.vy = p.vy * Math.pow(damping, dt * 20) + inp.my * inv * accel * dt;

      const maxSpd = isHyper ? 340 : 250;
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > maxSpd + 220) {
        p.vx = (p.vx / spd) * (maxSpd + 220);
        p.vy = (p.vy / spd) * (maxSpd + 220);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Orb pickups
      this.orbs = this.orbs.filter((orb) => {
        if (Math.hypot(p.x - orb.x, p.y - orb.y) < 28) {
          p.score += orb.points;
          this.ctx.emitEvent('orb_pickup', { playerId: p.id });
          return false;
        }
        return true;
      });

      // Void ring-out check
      if (Math.hypot(p.x, p.y) > this.arenaRadius + 14) {
        p.lives -= 1;
        if (p.lastShovedBy && now - p.lastShovedAtTs < 3500) {
          const attacker = this.players.get(p.lastShovedBy);
          if (attacker) {
            attacker.knockouts += 1;
            attacker.score += 60;
          }
        }
        this.ctx.emitEvent('ring_out', { playerId: p.id, livesLeft: p.lives });
        if (p.lives <= 0) {
          p.eliminated = true;
          if (this.bombHolderId === p.id) {
            this.assignRandomBomb(now);
          }
        } else {
          p.x = (Math.random() - 0.5) * 60;
          p.y = (Math.random() - 0.5) * 60;
          p.vx = 0;
          p.vy = 0;
          p.lastShovedBy = null;
        }
      }
    }

    // Player-to-player collisions & Bomb Tag transfer
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        if (a.eliminated || b.eliminated) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01 && dist < 38) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (38 - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const impulse = isIce ? 180 : 110;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;

          if (now >= this.bombImmuneUntilTs) {
            if (this.bombHolderId === a.id) {
              this.bombHolderId = b.id;
              this.bombImmuneUntilTs = now + 900;
              this.ctx.emitEvent('bomb_passed', { from: a.id, to: b.id });
            } else if (this.bombHolderId === b.id) {
              this.bombHolderId = a.id;
              this.bombImmuneUntilTs = now + 900;
              this.ctx.emitEvent('bomb_passed', { from: b.id, to: a.id });
            }
          }
        }
      }
    }

    // Survival points every 1s + orb respawn
    this.survivalSecondAccum += dt;
    if (this.survivalSecondAccum >= 1) {
      this.survivalSecondAccum -= 1;
      for (const p of this.players.values()) {
        if (!p.eliminated) p.score += 5;
      }
      if (this.orbs.length < 3) this.spawnOrbs(2);
    }

    // Check survivor win condition (when >=2 players started and <=1 remains)
    const remaining = Array.from(this.players.values()).filter((p) => !p.eliminated);
    if (
      (this.players.size >= 2 && remaining.length <= 1) ||
      (this.players.size === 1 && remaining.length === 0)
    ) {
      this.concludeMatch();
      return;
    }

    this.ctx.emitState();
    this.ctx.recordTickDuration?.(performance.now() - t0);
  }

  private updateBotChaos(botId: string, now: number): void {
    const bot = this.players.get(botId);
    const inp = this.inputs.get(botId);
    if (!bot || !inp || bot.eliminated) return;

    const inv = this.activeModifier.id === 'REVERSE_CONTROLS' ? -1 : 1;
    const distCenter = Math.hypot(bot.x, bot.y);

    // Stay away from void edge first!
    if (distCenter > this.arenaRadius * 0.65) {
      inp.mx = (-bot.x / distCenter) * inv;
      inp.my = (-bot.y / distCenter) * inv;
      return;
    }

    // If holding bomb, chase nearest rival; else collect orbs or circle center
    if (this.bombHolderId === bot.id) {
      const target = Array.from(this.players.values()).find(
        (p) => p.id !== bot.id && !p.eliminated
      );
      if (target) {
        const dx = target.x - bot.x;
        const dy = target.y - bot.y;
        const d = Math.hypot(dx, dy) || 1;
        inp.mx = (dx / d) * inv;
        inp.my = (dy / d) * inv;
        if (d < 85 && now >= bot.dashReadyAtTs) {
          this.handleAction(bot.id, 'dash', {});
        }
        return;
      }
    }

    if (this.orbs.length > 0) {
      const orb = this.orbs[0];
      const dx = orb.x - bot.x;
      const dy = orb.y - bot.y;
      const d = Math.hypot(dx, dy) || 1;
      inp.mx = (dx / d) * inv;
      inp.my = (dy / d) * inv;
    } else {
      inp.mx = Math.cos(now / 700) * 0.6 * inv;
      inp.my = Math.sin(now / 700) * 0.6 * inv;
    }
  }

  private concludeMatch(): void {
    if (this.finished) return;
    this.finished = true;
    this.dispose();

    const list = Array.from(this.players.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      return b.lives - a.lives;
    });

    if (list.length > 0) {
      this.winnerPlayerId = list[0].id;
    }

    this.ctx.emitEvent('chaos_end', { winnerId: this.winnerPlayerId });
    this.ctx.emitState();
    this.ctx.onFinish();
  }

  public onPlayerDisconnect(playerId: string): void {
    const inp = this.inputs.get(playerId);
    if (inp) {
      inp.mx = 0;
      inp.my = 0;
    }
  }
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.finished) return null;
    const list = Array.from(this.players.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      return b.lives - a.lives;
    });

    return {
      isDraw: false,
      rankings: list.map((p, idx) => ({
        playerId: p.id,
        rank: idx + 1,
        score: p.score + p.lives * 30,
        isWinner: p.id === this.winnerPlayerId,
        stats: {
          Score: p.score,
          Knockouts: p.knockouts,
          Lives: p.lives,
        },
      })),
    };
  }

  public dispose(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }
}
