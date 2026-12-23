import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export interface TapRacerState {
  playerId: string;
  taps: number;
  progressPct: number;
  finishedAtMs: number | null;
  peakTps: number;
  macroWarningUntilTs: number;
}

export interface TapRacePublicState {
  phase: 'countdown' | 'racing' | 'finished';
  targetTaps: number;
  countdownEndsTs: number;
  raceEndsTs: number;
  racers: Record<string, TapRacerState>;
  winnerPlayerId: string | null;
  finished: boolean;
}

export class TapRaceEngine implements ServerGameInstance {
  public readonly gameId = 'tap-race';
  private state: TapRacePublicState;
  private raceStartedAtMs = 0;
  private tapHistoryByPlayer = new Map<string, number[]>();
  private countdownTimer: NodeJS.Timeout | null = null;
  private endTimer: NodeJS.Timeout | null = null;
  private broadcastInterval: NodeJS.Timeout | null = null;
  private botInterval: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(private readonly ctx: ServerGameContext) {
    let targetTaps = Number(ctx.settings.customOptions.targetTaps) || 80;
    if (ctx.settings.modeId === 'endurance-140') targetTaps = 140;
    targetTaps = Math.max(20, Math.min(300, targetTaps));

    const durationMs = targetTaps > 100 ? 30000 : 20000;
    const now = Date.now();
    const racers: Record<string, TapRacerState> = {};

    for (const p of ctx.players) {
      racers[p.id] = {
        playerId: p.id,
        taps: 0,
        progressPct: 0,
        finishedAtMs: null,
        peakTps: 0,
        macroWarningUntilTs: 0,
      };
      this.tapHistoryByPlayer.set(p.id, []);
    }

    this.state = {
      phase: 'countdown',
      targetTaps,
      countdownEndsTs: now + 3000,
      raceEndsTs: now + 3000 + durationMs,
      racers,
      winnerPlayerId: null,
      finished: false,
    };
  }

  public start(): void {
    const durationMs = this.state.raceEndsTs - this.state.countdownEndsTs;
    this.countdownTimer = setTimeout(() => {
      if (this.state.finished) return;
      this.state.phase = 'racing';
      this.raceStartedAtMs = Date.now();
      this.state.raceEndsTs = this.raceStartedAtMs + durationMs;
      this.ctx.emitEvent('race_go', {});
      this.ctx.emitState();

      this.endTimer = setTimeout(() => {
        this.finishRace();
      }, durationMs);

      this.startBotRunners();
    }, 3000);

    this.broadcastInterval = setInterval(() => {
      if (this.dirty && !this.state.finished) {
        this.dirty = false;
        this.ctx.emitState();
      }
    }, 100);

    this.ctx.emitState();
  }

  private startBotRunners(): void {
    const bots = this.ctx.players.filter((p) => p.isBot);
    if (bots.length === 0) return;

    this.botInterval = setInterval(() => {
      if (this.state.finished || this.state.phase !== 'racing') return;
      for (const b of bots) {
        if (Math.random() < 0.58) {
          this.recordValidatedTap(b.id, Date.now(), true);
        }
      }
    }, 105);
  }

  public getStateForPlayer(): TapRacePublicState {
    return this.state;
  }

  public handleAction(
    playerId: string,
    action: string
  ): { ok: boolean; error?: string } {
    if (this.state.finished) return { ok: false, error: 'Race already finished.' };
    if (action !== 'tap') return { ok: false, error: 'Unsupported Tap Race action.' };
    if (this.state.phase !== 'racing') {
      return { ok: false, error: 'Wait for the GO signal!' };
    }
    const racer = this.state.racers[playerId];
    if (!racer) return { ok: false, error: 'Not a participant in this race.' };

    return this.recordValidatedTap(playerId, Date.now(), false);
  }

  private recordValidatedTap(
    playerId: string,
    nowMs: number,
    isBot: boolean
  ): { ok: boolean; error?: string } {
    const racer = this.state.racers[playerId];
    if (!racer || racer.finishedAtMs !== null) return { ok: true };

    if (!isBot) {
      if (nowMs < racer.macroWarningUntilTs) {
        return { ok: false, error: 'Anti-macro cooldown active!' };
      }

      const history = this.tapHistoryByPlayer.get(playerId) || [];
      if (history.length > 0) {
        const delta = nowMs - history[history.length - 1];
        // Cap impossible >26 taps/sec bursts
        if (delta < 38) {
          return { ok: false, error: 'Tap rate exceeded physical threshold.' };
        }
      }
      history.push(nowMs);
      if (history.length > 14) history.shift();
      this.tapHistoryByPlayer.set(playerId, history);

      // Anti-macro zero-variance cadence detection over 12 consecutive fast taps
      if (history.length >= 13) {
        const intervals: number[] = [];
        for (let i = 1; i < history.length; i++) {
          intervals.push(history[i] - history[i - 1]);
        }
        const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        if (mean < 115) {
          const variance =
            intervals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / intervals.length;
          const stdDev = Math.sqrt(variance);
          if (stdDev < 1.1) {
            racer.macroWarningUntilTs = nowMs + 850;
            this.dirty = true;
            return { ok: false, error: 'Synthetic macro rhythm detected.' };
          }
        }
      }

      const oneSecAgo = nowMs - 1000;
      const tps = history.filter((t) => t >= oneSecAgo).length;
      if (tps > racer.peakTps) racer.peakTps = tps;
    } else {
      racer.peakTps = Math.max(racer.peakTps, 6);
    }

    racer.taps += 1;
    racer.progressPct = Math.min(100, Math.round((racer.taps / this.state.targetTaps) * 100));
    this.dirty = true;

    if (racer.taps >= this.state.targetTaps) {
      racer.finishedAtMs = Math.max(100, nowMs - this.raceStartedAtMs);
      if (!this.state.winnerPlayerId) {
        this.state.winnerPlayerId = playerId;
        this.finishRace();
      }
    }

    return { ok: true };
  }

  private finishRace(): void {
    if (this.state.finished) return;
    this.state.finished = true;
    this.state.phase = 'finished';

    if (!this.state.winnerPlayerId) {
      const sorted = Object.values(this.state.racers).sort((a, b) => b.taps - a.taps);
      if (sorted.length > 0 && sorted[0].taps > 0) {
        const topTaps = sorted[0].taps;
        const tied = sorted.filter((s) => s.taps === topTaps);
        if (tied.length === 1) {
          this.state.winnerPlayerId = tied[0].playerId;
        }
      }
    }

    this.dispose();
    this.ctx.emitEvent('race_finished', { winnerId: this.state.winnerPlayerId });
    this.ctx.emitState();
    this.ctx.onFinish();
  }

  public onPlayerDisconnect(): void {}
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.state.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.state.finished) return null;
    const list = Object.values(this.state.racers).slice();
    list.sort((a, b) => {
      if (a.finishedAtMs !== null && b.finishedAtMs !== null) {
        return a.finishedAtMs - b.finishedAtMs;
      }
      if (a.finishedAtMs !== null) return -1;
      if (b.finishedAtMs !== null) return 1;
      return b.taps - a.taps;
    });

    const isDraw = list.length >= 2 && this.state.winnerPlayerId === null;
    return {
      isDraw,
      rankings: list.map((r, idx) => {
        const isWinner = !isDraw && r.playerId === this.state.winnerPlayerId;
        return {
          playerId: r.playerId,
          rank: isDraw && r.taps === list[0].taps ? 1 : idx + 1,
          score: r.taps * 5 + (isWinner ? 100 : 0),
          isWinner,
          stats: {
            Taps: `${r.taps}/${this.state.targetTaps}`,
            'Peak TPS': r.peakTps,
            Time: r.finishedAtMs ? `${(r.finishedAtMs / 1000).toFixed(2)}s` : 'Time Up',
          },
        };
      }),
    };
  }

  public dispose(): void {
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.endTimer) clearTimeout(this.endTimer);
    if (this.broadcastInterval) clearInterval(this.broadcastInterval);
    if (this.botInterval) clearInterval(this.botInterval);
    this.countdownTimer = null;
    this.endTimer = null;
    this.broadcastInterval = null;
    this.botInterval = null;
  }
}
