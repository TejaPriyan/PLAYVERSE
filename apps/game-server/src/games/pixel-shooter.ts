import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type WeaponId = 'pulse' | 'scatter' | 'rail';

interface WeaponSpec {
  id: WeaponId;
  name: string;
  fireIntervalMs: number;
  damage: number;
  speed: number;
  pellets: number;
  spreadRad: number;
  magSize: number;
  reloadMs: number;
}

const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse: {
    id: 'pulse',
    name: 'Pulse Rifle',
    fireIntervalMs: 180,
    damage: 22,
    speed: 680,
    pellets: 1,
    spreadRad: 0.03,
    magSize: 20,
    reloadMs: 1100,
  },
  scatter: {
    id: 'scatter',
    name: 'Scatter Blaster',
    fireIntervalMs: 550,
    damage: 16,
    speed: 560,
    pellets: 4,
    spreadRad: 0.24,
    magSize: 8,
    reloadMs: 1300,
  },
  rail: {
    id: 'rail',
    name: 'Rail Sniper',
    fireIntervalMs: 850,
    damage: 58,
    speed: 1050,
    pellets: 1,
    spreadRad: 0.005,
    magSize: 5,
    reloadMs: 1500,
  },
};

export interface ArenaObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAP_OBSTACLES: Record<string, ArenaObstacle[]> = {
  'neon-citadel': [
    { x: 430, y: 290, w: 140, h: 120 },
    { x: 180, y: 140, w: 110, h: 90 },
    { x: 710, y: 140, w: 110, h: 90 },
    { x: 180, y: 470, w: 110, h: 90 },
    { x: 710, y: 470, w: 110, h: 90 },
  ],
  'cyber-bunker': [
    { x: 260, y: 120, w: 70, h: 210 },
    { x: 670, y: 370, w: 70, h: 210 },
    { x: 420, y: 180, w: 160, h: 60 },
    { x: 420, y: 460, w: 160, h: 60 },
  ],
};

export interface ShooterPlayerEntity {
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
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  weaponAmmo?: Record<WeaponId, number>;
  reloadingUntilTs: number;
  overdriveUntilTs: number;
  alive: boolean;
  respawnAtTs: number;
  kills: number;
  deaths: number;
  damageDealt: number;
}

export interface ShooterBullet {
  id: number;
  ownerId: string;
  team: 'A' | 'B' | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  color: string;
  ttlMs: number;
}

export interface ShooterPickup {
  id: number;
  kind: 'medkit' | 'shield' | 'overdrive';
  x: number;
  y: number;
  active: boolean;
  respawnAtTs: number;
}

export interface ShooterDrone {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
}

export interface PixelShooterPublicState {
  arenaWidth: number;
  arenaHeight: number;
  mapId: string;
  modeId: string;
  scoreLimit: number;
  wave: number;
  teamScores: { A: number; B: number };
  endsAtTs: number;
  obstacles: ArenaObstacle[];
  players: ShooterPlayerEntity[];
  bullets: { id: number; x: number; y: number; color: string }[];
  pickups: { id: number; kind: ShooterPickup['kind']; x: number; y: number; active: boolean }[];
  drones: ShooterDrone[];
  winnerPlayerIds: string[];
  finished: boolean;
}

interface PlayerInputIntent {
  mx: number;
  my: number;
  aim: number;
  shooting: boolean;
  lastFireTs: number;
}

export class PixelShooterEngine implements ServerGameInstance {
  public readonly gameId = 'pixel-shooter';
  private readonly width = 1000;
  private readonly height = 700;
  private readonly mapId: string;
  private readonly modeId: string;
  private readonly scoreLimit: number;
  private readonly obstacles: ArenaObstacle[];
  private players = new Map<string, ShooterPlayerEntity>();
  private inputs = new Map<string, PlayerInputIntent>();
  private bullets: ShooterBullet[] = [];
  private pickups: ShooterPickup[] = [];
  private drones: ShooterDrone[] = [];
  private nextEntityId = 1;
  private wave = 1;
  private teamScores = { A: 0, B: 0 };
  private endsAtTs: number;
  private winnerPlayerIds: string[] = [];
  private finished = false;
  private tickInterval: NodeJS.Timeout | null = null;
  private lastTickMs = Date.now();

  constructor(private readonly ctx: ServerGameContext) {
    this.mapId = MAP_OBSTACLES[ctx.settings.mapId] ? ctx.settings.mapId : 'neon-citadel';
    this.modeId = ['ffa', 'tdm', 'coop-survival'].includes(ctx.settings.modeId)
      ? ctx.settings.modeId
      : 'ffa';
    this.scoreLimit = Math.max(5, Math.min(30, Number(ctx.settings.customOptions.scoreLimit) || 10));
    this.obstacles = MAP_OBSTACLES[this.mapId];
    this.endsAtTs = Date.now() + 120000;

    ctx.players.forEach((p, idx) => {
      const team: 'A' | 'B' | null =
        this.modeId === 'coop-survival'
          ? 'A'
          : this.modeId === 'tdm'
            ? p.team || (idx % 2 === 0 ? 'A' : 'B')
            : null;
      const spawn = this.pickSpawnPoint(idx);
      const wSpec = WEAPONS.pulse;
      this.players.set(p.id, {
        id: p.id,
        displayName: p.displayName,
        color: team === 'A' ? '#06b6d4' : team === 'B' ? '#ec4899' : p.avatarColor,
        team,
        x: spawn.x,
        y: spawn.y,
        aimAngle: 0,
        hp: 100,
        maxHp: 100,
        shield: 25,
        weaponId: 'pulse',
        ammo: wSpec.magSize,
        maxAmmo: wSpec.magSize,
        weaponAmmo: {
          pulse: WEAPONS.pulse.magSize,
          scatter: WEAPONS.scatter.magSize,
          rail: WEAPONS.rail.magSize,
        },
        reloadingUntilTs: 0,
        overdriveUntilTs: 0,
        alive: true,
        respawnAtTs: 0,
        kills: 0,
        deaths: 0,
        damageDealt: 0,
      });
      this.inputs.set(p.id, { mx: 0, my: 0, aim: 0, shooting: false, lastFireTs: 0 });
    });

    this.pickups = [
      { id: this.nextEntityId++, kind: 'overdrive', x: 500, y: 120, active: true, respawnAtTs: 0 },
      { id: this.nextEntityId++, kind: 'medkit', x: 110, y: 350, active: true, respawnAtTs: 0 },
      { id: this.nextEntityId++, kind: 'shield', x: 890, y: 350, active: true, respawnAtTs: 0 },
      { id: this.nextEntityId++, kind: 'medkit', x: 500, y: 580, active: true, respawnAtTs: 0 },
    ];

    if (this.modeId === 'coop-survival') {
      this.spawnDroneWave(1);
    }
  }

  private pickSpawnPoint(seedIdx: number): { x: number; y: number } {
    const pts = [
      { x: 90, y: 90 },
      { x: 910, y: 610 },
      { x: 910, y: 90 },
      { x: 90, y: 610 },
      { x: 500, y: 70 },
      { x: 500, y: 630 },
      { x: 80, y: 350 },
      { x: 920, y: 350 },
    ];
    return pts[seedIdx % pts.length];
  }

  private spawnDroneWave(waveNum: number): void {
    const count = 3 + waveNum * 2;
    for (let i = 0; i < count; i++) {
      const edge = i % 4;
      const x = edge === 0 ? 50 : edge === 1 ? 950 : crypto.randomInt(100, 900);
      const y = edge === 2 ? 50 : edge === 3 ? 650 : crypto.randomInt(100, 600);
      const hp = 45 + waveNum * 12;
      this.drones.push({
        id: this.nextEntityId++,
        x,
        y,
        hp,
        maxHp: hp,
        speed: 115 + waveNum * 12,
      });
    }
  }

  public start(): void {
    this.lastTickMs = Date.now();
    this.endsAtTs = this.lastTickMs + 120000;
    this.tickInterval = setInterval(() => this.stepSimulation(), 50);
    this.ctx.emitState();
  }

  public getStateForPlayer(): PixelShooterPublicState {
    return {
      arenaWidth: this.width,
      arenaHeight: this.height,
      mapId: this.mapId,
      modeId: this.modeId,
      scoreLimit: this.scoreLimit,
      wave: this.wave,
      teamScores: this.teamScores,
      endsAtTs: this.endsAtTs,
      obstacles: this.obstacles,
      players: Array.from(this.players.values()),
      bullets: this.bullets.map((b) => ({
        id: b.id,
        x: Math.round(b.x),
        y: Math.round(b.y),
        color: b.color,
      })),
      pickups: this.pickups.map((pk) => ({
        id: pk.id,
        kind: pk.kind,
        x: pk.x,
        y: pk.y,
        active: pk.active,
      })),
      drones: this.drones,
      winnerPlayerIds: this.winnerPlayerIds,
      finished: this.finished,
    };
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.finished) return { ok: false, error: 'Match ended.' };
    const ent = this.players.get(playerId);
    const inp = this.inputs.get(playerId);
    if (!ent || !inp) return { ok: false, error: 'Unknown operator.' };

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
      if (typeof data.aim === 'number' && Number.isFinite(data.aim)) {
        inp.aim = data.aim;
        ent.aimAngle = data.aim;
      }
      if (typeof data.shooting === 'boolean') {
        inp.shooting = data.shooting;
      }
      return { ok: true };
    }

    if (action === 'switch_weapon') {
      const wid = data.weaponId as WeaponId;
      if (!WEAPONS[wid]) return { ok: false, error: 'Unknown weapon.' };
      if (ent.weaponId !== wid) {
        if (!ent.weaponAmmo) {
          ent.weaponAmmo = {
            pulse: WEAPONS.pulse.magSize,
            scatter: WEAPONS.scatter.magSize,
            rail: WEAPONS.rail.magSize,
          };
        }
        ent.weaponAmmo[ent.weaponId] = ent.ammo;
        ent.weaponId = wid;
        ent.maxAmmo = WEAPONS[wid].magSize;
        ent.ammo = ent.weaponAmmo[wid];
        ent.reloadingUntilTs = ent.ammo <= 0 ? Date.now() + WEAPONS[wid].reloadMs : Date.now() + 350;
      }
      return { ok: true };
    }

    if (action === 'reload') {
      const spec = WEAPONS[ent.weaponId];
      if (ent.ammo < spec.magSize && Date.now() >= ent.reloadingUntilTs) {
        ent.reloadingUntilTs = Date.now() + spec.reloadMs;
      }
      return { ok: true };
    }

    return { ok: false, error: 'Unsupported shooter action.' };
  }

  private stepSimulation(): void {
    if (this.finished) return;
    const t0 = performance.now();
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.01, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    if (now >= this.endsAtTs) {
      this.concludeMatch();
      return;
    }

    // Update bots AI
    for (const rp of this.ctx.players) {
      if (!rp.isBot) continue;
      this.updateBotIntent(rp.id, now);
    }

    // Update players
    for (const ent of this.players.values()) {
      if (!ent.alive) {
        if (now >= ent.respawnAtTs) {
          const sp = this.pickSpawnPoint(crypto.randomInt(0, 8));
          ent.x = sp.x;
          ent.y = sp.y;
          ent.hp = ent.maxHp;
          ent.shield = 25;
          ent.weaponAmmo = {
            pulse: WEAPONS.pulse.magSize,
            scatter: WEAPONS.scatter.magSize,
            rail: WEAPONS.rail.magSize,
          };
          ent.ammo = WEAPONS[ent.weaponId].magSize;
          ent.alive = true;
        }
        continue;
      }

      if (ent.reloadingUntilTs > 0 && now >= ent.reloadingUntilTs) {
        ent.reloadingUntilTs = 0;
        ent.ammo = WEAPONS[ent.weaponId].magSize;
      }

      const inp = this.inputs.get(ent.id)!;
      const speed = now < ent.overdriveUntilTs ? 315 : 245;
      const nextX = this.clamp(ent.x + inp.mx * speed * dt, 22, this.width - 22);
      if (!this.collidesAnyObstacle(nextX, ent.y, 18)) {
        ent.x = nextX;
      }
      const nextY = this.clamp(ent.y + inp.my * speed * dt, 22, this.height - 22);
      if (!this.collidesAnyObstacle(ent.x, nextY, 18)) {
        ent.y = nextY;
      }

      // Pickups check
      for (const pk of this.pickups) {
        if (!pk.active) {
          if (now >= pk.respawnAtTs) pk.active = true;
          continue;
        }
        if (Math.hypot(ent.x - pk.x, ent.y - pk.y) < 30) {
          pk.active = false;
          pk.respawnAtTs = now + 10000;
          if (pk.kind === 'medkit') ent.hp = Math.min(ent.maxHp, ent.hp + 50);
          if (pk.kind === 'shield') ent.shield = Math.min(75, ent.shield + 50);
          if (pk.kind === 'overdrive') ent.overdriveUntilTs = now + 7000;
          this.ctx.emitEvent('pickup', { playerId: ent.id, kind: pk.kind });
        }
      }

      // Firing check
      const spec = WEAPONS[ent.weaponId];
      const fireInterval = now < ent.overdriveUntilTs ? spec.fireIntervalMs * 0.7 : spec.fireIntervalMs;
      if (
        inp.shooting &&
        now >= ent.reloadingUntilTs &&
        now - inp.lastFireTs >= fireInterval
      ) {
        if (ent.ammo <= 0) {
          ent.reloadingUntilTs = now + spec.reloadMs;
        } else {
          inp.lastFireTs = now;
          ent.ammo -= 1;
          for (let i = 0; i < spec.pellets; i++) {
            const jitter = (Math.random() - 0.5) * spec.spreadRad;
            const ang = inp.aim + jitter;
            this.bullets.push({
              id: this.nextEntityId++,
              ownerId: ent.id,
              team: ent.team,
              x: ent.x + Math.cos(ang) * 22,
              y: ent.y + Math.sin(ang) * 22,
              vx: Math.cos(ang) * spec.speed,
              vy: Math.sin(ang) * spec.speed,
              damage: spec.damage,
              color: ent.color,
              ttlMs: 1300,
            });
          }
          if (ent.ammo === 0) {
            ent.reloadingUntilTs = now + spec.reloadMs;
          }
        }
      }
    }

    // Update bullets with swept segment-to-circle checks to prevent high-speed tunneling
    const distPointToSeg = (
      px: number,
      py: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number
    ): number => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };

    const survivingBullets: ShooterBullet[] = [];
    for (const b of this.bullets) {
      const prevX = b.x;
      const prevY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.ttlMs -= dt * 1000;
      if (
        b.ttlMs <= 0 ||
        b.x < 0 ||
        b.x > this.width ||
        b.y < 0 ||
        b.y > this.height ||
        this.collidesAnyObstacle(b.x, b.y, 4) ||
        this.collidesAnyObstacle((prevX + b.x) * 0.5, (prevY + b.y) * 0.5, 4)
      ) {
        continue;
      }

      let hit = false;

      if (this.modeId === 'coop-survival') {
        for (const dr of this.drones) {
          if (distPointToSeg(dr.x, dr.y, prevX, prevY, b.x, b.y) < 22) {
            dr.hp -= b.damage;
            const shooter = this.players.get(b.ownerId);
            if (shooter) shooter.damageDealt += b.damage;
            hit = true;
            if (dr.hp <= 0 && shooter) {
              shooter.kills += 1;
              this.teamScores.A += 1;
              this.ctx.emitEvent('elimination', { killerId: shooter.id, drone: true });
            }
            break;
          }
        }
      } else {
        for (const target of this.players.values()) {
          if (!target.alive || target.id === b.ownerId) continue;
          if (b.team && target.team && b.team === target.team) continue;

          if (distPointToSeg(target.x, target.y, prevX, prevY, b.x, b.y) < 20) {
            hit = true;
            let remDmg = b.damage;
            if (target.shield > 0) {
              const absorbed = Math.min(target.shield, remDmg);
              target.shield -= absorbed;
              remDmg -= absorbed;
            }
            target.hp -= remDmg;
            const shooter = this.players.get(b.ownerId);
            if (shooter) shooter.damageDealt += b.damage;

            if (target.hp <= 0) {
              target.hp = 0;
              target.alive = false;
              target.deaths += 1;
              target.respawnAtTs = now + 2400;
              if (shooter) {
                shooter.kills += 1;
                if (shooter.team === 'A') this.teamScores.A += 1;
                if (shooter.team === 'B') this.teamScores.B += 1;
                this.ctx.emitEvent('elimination', {
                  killerId: shooter.id,
                  victimId: target.id,
                });
                if (
                  (this.modeId === 'ffa' && shooter.kills >= this.scoreLimit) ||
                  (this.modeId === 'tdm' &&
                    (this.teamScores.A >= this.scoreLimit || this.teamScores.B >= this.scoreLimit))
                ) {
                  this.concludeMatch();
                  return;
                }
              }
            }
            break;
          }
        }
      }

      if (!hit) survivingBullets.push(b);
    }
    this.bullets = survivingBullets;

    // Update Co-op Drones
    if (this.modeId === 'coop-survival') {
      this.drones = this.drones.filter((d) => d.hp > 0);
      if (this.drones.length === 0) {
        this.wave += 1;
        if (this.wave > 5) {
          this.concludeMatch();
          return;
        }
        this.spawnDroneWave(this.wave);
      }

      const aliveHumans = Array.from(this.players.values()).filter((p) => p.alive);
      for (const dr of this.drones) {
        if (aliveHumans.length === 0) break;
        let nearest = aliveHumans[0];
        let bestDist = Math.hypot(nearest.x - dr.x, nearest.y - dr.y);
        for (const h of aliveHumans) {
          const d = Math.hypot(h.x - dr.x, h.y - dr.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = h;
          }
        }
        const ang = Math.atan2(nearest.y - dr.y, nearest.x - dr.x);
        dr.x = this.clamp(dr.x + Math.cos(ang) * dr.speed * dt, 20, this.width - 20);
        dr.y = this.clamp(dr.y + Math.sin(ang) * dr.speed * dt, 20, this.height - 20);
        if (bestDist < 26) {
          nearest.hp -= 28 * dt;
          if (nearest.hp <= 0) {
            nearest.hp = 0;
            nearest.alive = false;
            nearest.deaths += 1;
            nearest.respawnAtTs = now + 3000;
          }
        }
      }
    }

    this.ctx.emitState();
    this.ctx.recordTickDuration?.(performance.now() - t0);
  }

  private updateBotIntent(botId: string, now: number): void {
    const bot = this.players.get(botId);
    const inp = this.inputs.get(botId);
    if (!bot || !inp || !bot.alive) return;

    let targetX = 500;
    let targetY = 350;
    let hasEnemy = false;

    if (this.modeId === 'coop-survival' && this.drones.length > 0) {
      targetX = this.drones[0].x;
      targetY = this.drones[0].y;
      hasEnemy = true;
    } else {
      let bestDist = 99999;
      for (const other of this.players.values()) {
        if (!other.alive || other.id === bot.id) continue;
        if (bot.team && other.team && bot.team === other.team) continue;
        const d = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (d < bestDist) {
          bestDist = d;
          targetX = other.x;
          targetY = other.y;
          hasEnemy = true;
        }
      }
    }

    const dx = targetX - bot.x;
    const dy = targetY - bot.y;
    const dist = Math.hypot(dx, dy);
    inp.aim = Math.atan2(dy, dx);
    bot.aimAngle = inp.aim;
    const strafe = Math.sin(now / 450 + bot.x * 0.01);
    if (dist > 220) {
      inp.mx = dx / Math.max(1, dist) + -Math.sin(inp.aim) * strafe * 0.5;
      inp.my = dy / Math.max(1, dist) + Math.cos(inp.aim) * strafe * 0.5;
    } else {
      inp.mx = -Math.sin(inp.aim) * strafe;
      inp.my = Math.cos(inp.aim) * strafe;
    }
    const mag = Math.hypot(inp.mx, inp.my);
    if (mag > 1) {
      inp.mx /= mag;
      inp.my /= mag;
    }
    inp.shooting = hasEnemy && dist < 560;
  }

  private collidesAnyObstacle(cx: number, cy: number, radius: number): boolean {
    for (const ob of this.obstacles) {
      const closestX = this.clamp(cx, ob.x, ob.x + ob.w);
      const closestY = this.clamp(cy, ob.y, ob.y + ob.h);
      if (Math.hypot(cx - closestX, cy - closestY) < radius) return true;
    }
    return false;
  }

  private clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
  }

  private concludeMatch(): void {
    if (this.finished) return;
    this.finished = true;
    this.dispose();

    const list = Array.from(this.players.values());
    if (this.modeId === 'coop-survival') {
      // Everyone wins if wave > 5 or at least 10 team kills!
      if (this.wave > 5 || this.teamScores.A >= 10) {
        this.winnerPlayerIds = list.map((p) => p.id);
      }
    } else if (this.modeId === 'tdm') {
      if (this.teamScores.A > this.teamScores.B) {
        this.winnerPlayerIds = list.filter((p) => p.team === 'A').map((p) => p.id);
      } else if (this.teamScores.B > this.teamScores.A) {
        this.winnerPlayerIds = list.filter((p) => p.team === 'B').map((p) => p.id);
      }
    } else {
      list.sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt);
      if (list.length > 0 && (list[0].kills > 0 || list[0].damageDealt > 0)) {
        this.winnerPlayerIds = [list[0].id];
      }
    }

    this.ctx.emitEvent('shooter_end', { winners: this.winnerPlayerIds });
    this.ctx.emitState();
    this.ctx.onFinish();
  }

  public onPlayerDisconnect(playerId: string): void {
    const inp = this.inputs.get(playerId);
    if (inp) {
      inp.mx = 0;
      inp.my = 0;
      inp.shooting = false;
    }
  }
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.finished) return null;
    const list = Array.from(this.players.values()).sort(
      (a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt
    );
    const isDraw = list.length >= 2 && this.winnerPlayerIds.length === 0;
    return {
      isDraw,
      rankings: list.map((p, idx) => {
        const isWinner = this.winnerPlayerIds.includes(p.id);
        return {
          playerId: p.id,
          rank: isWinner ? 1 : idx + 1,
          score: p.kills * 100 + Math.round(p.damageDealt * 0.4),
          isWinner,
          stats: {
            Eliminations: p.kills,
            Deaths: p.deaths,
            Damage: Math.round(p.damageDealt),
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
