import crypto from 'node:crypto';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export interface ReflexPlayerRound {
  reacted: boolean;
  falseStart: boolean;
  reactionMs: number | null;
  roundScore: number;
}

export interface ReflexPlayerTotals {
  playerId: string;
  totalScore: number;
  bestReactionMs: number | null;
  falseStarts: number;
  validReactions: number[];
}

export interface FastestFingerPublicState {
  currentRound: number;
  totalRounds: number;
  phase: 'arming' | 'signal' | 'round_summary' | 'finished';
  roundResults: Record<string, ReflexPlayerRound>;
  totals: Record<string, ReflexPlayerTotals>;
  statusBanner: string;
  winnerPlayerId: string | null;
  finished: boolean;
}

export class FastestFingerEngine implements ServerGameInstance {
  public readonly gameId = 'fastest-finger';
  private state: FastestFingerPublicState;
  private signalPerfTs = 0;
  private signalTimer: NodeJS.Timeout | null = null;
  private roundCapTimer: NodeJS.Timeout | null = null;
  private nextRoundTimer: NodeJS.Timeout | null = null;
  private botTimers: NodeJS.Timeout[] = [];

  constructor(private readonly ctx: ServerGameContext) {
    const totals: Record<string, ReflexPlayerTotals> = {};
    const roundResults: Record<string, ReflexPlayerRound> = {};
    for (const p of ctx.players) {
      totals[p.id] = {
        playerId: p.id,
        totalScore: 0,
        bestReactionMs: null,
        falseStarts: 0,
        validReactions: [],
      };
      roundResults[p.id] = {
        reacted: false,
        falseStart: false,
        reactionMs: null,
        roundScore: 0,
      };
    }

    this.state = {
      currentRound: 1,
      totalRounds: 5,
      phase: 'arming',
      roundResults,
      totals,
      statusBanner: 'Round 1 — Wait for EMERALD SIGNAL...',
      winnerPlayerId: null,
      finished: false,
    };
  }

  public start(): void {
    this.beginRound(1);
  }

  private beginRound(roundNum: number): void {
    this.clearTimers();
    this.state.currentRound = roundNum;
    this.state.phase = 'arming';
    this.state.statusBanner = `Round ${roundNum}/${this.state.totalRounds} — Hold steady...`;

    for (const p of this.ctx.players) {
      this.state.roundResults[p.id] = {
        reacted: false,
        falseStart: false,
        reactionMs: null,
        roundScore: 0,
      };
    }
    this.ctx.emitState();

    const delayMs = crypto.randomInt(1500, 3800);
    this.signalTimer = setTimeout(() => {
      if (this.state.finished) return;
      this.triggerSignal();
    }, delayMs);
  }

  public triggerSignal(): void {
    this.state.phase = 'signal';
    this.signalPerfTs = Date.now();
    this.state.statusBanner = 'STRIKE NOW!';
    this.ctx.emitEvent('reflex_signal', { round: this.state.currentRound });
    this.ctx.emitState();

    // Schedule bots with human-like 210..360ms reaction times
    for (const p of this.ctx.players) {
      if (!p.isBot) continue;
      const botDelay = crypto.randomInt(215, 365);
      const t = setTimeout(() => {
        if (this.state.phase === 'signal' && !this.state.roundResults[p.id]?.reacted) {
          this.recordReaction(p.id, botDelay);
        }
      }, botDelay);
      this.botTimers.push(t);
    }

    this.roundCapTimer = setTimeout(() => {
      if (this.state.phase === 'signal') {
        this.concludeRound();
      }
    }, 2400);
  }

  public getStateForPlayer(): FastestFingerPublicState {
    return this.state;
  }

  public handleAction(
    playerId: string,
    action: string
  ): { ok: boolean; error?: string } {
    if (this.state.finished) return { ok: false, error: 'Match finished.' };
    if (action !== 'react') return { ok: false, error: 'Unsupported action.' };

    const rr = this.state.roundResults[playerId];
    const tot = this.state.totals[playerId];
    if (!rr || !tot) return { ok: false, error: 'Not a participant.' };
    if (rr.reacted) return { ok: false, error: 'Already reacted this round.' };

    if (this.state.phase === 'arming') {
      rr.reacted = true;
      rr.falseStart = true;
      rr.roundScore = 0;
      tot.falseStarts += 1;
      this.ctx.emitEvent('false_start', { playerId });
      this.ctx.emitState();
      this.checkAllReacted();
      return { ok: true };
    }

    if (this.state.phase === 'signal') {
      const elapsedMs = Math.round(Date.now() - this.signalPerfTs);
      if (elapsedMs < 55) {
        rr.reacted = true;
        rr.falseStart = true;
        rr.roundScore = 0;
        tot.falseStarts += 1;
        this.ctx.emitState();
        this.checkAllReacted();
        return { ok: false, error: 'Pre-fire below 55ms physiological threshold rejected.' };
      }
      this.recordReaction(playerId, elapsedMs);
      return { ok: true };
    }

    return { ok: false, error: 'Next round is preparing.' };
  }

  private recordReaction(playerId: string, reactionMs: number): void {
    const rr = this.state.roundResults[playerId];
    const tot = this.state.totals[playerId];
    if (!rr || !tot || rr.reacted) return;

    const roundScore = Math.max(50, 650 - reactionMs);
    rr.reacted = true;
    rr.reactionMs = reactionMs;
    rr.roundScore = roundScore;

    tot.totalScore += roundScore;
    tot.validReactions.push(reactionMs);
    if (tot.bestReactionMs === null || reactionMs < tot.bestReactionMs) {
      tot.bestReactionMs = reactionMs;
    }

    this.ctx.emitEvent('reflex_hit', { playerId, reactionMs, roundScore });
    this.ctx.emitState();
    this.checkAllReacted();
  }

  private checkAllReacted(): void {
    const allDone = this.ctx.players.every((p) => this.state.roundResults[p.id]?.reacted);
    if (allDone && (this.state.phase === 'signal' || this.state.phase === 'arming')) {
      this.concludeRound();
    }
  }

  private concludeRound(): void {
    this.clearTimers();
    if (this.state.currentRound >= this.state.totalRounds) {
      this.finishMatch();
      return;
    }

    this.state.phase = 'round_summary';
    this.state.statusBanner = `Round ${this.state.currentRound} complete! Next signal incoming...`;
    this.ctx.emitState();

    this.nextRoundTimer = setTimeout(() => {
      if (!this.state.finished) {
        this.beginRound(this.state.currentRound + 1);
      }
    }, 1500);
  }

  private finishMatch(): void {
    this.state.finished = true;
    this.state.phase = 'finished';

    const list = Object.values(this.state.totals).sort((a, b) => b.totalScore - a.totalScore);
    if (list.length > 0 && list[0].totalScore > 0) {
      const top = list[0].totalScore;
      const tied = list.filter((t) => t.totalScore === top);
      if (tied.length === 1) {
        this.state.winnerPlayerId = tied[0].playerId;
      }
    }
    this.state.statusBanner = 'Reflex Showdown Complete!';
    this.clearTimers();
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
    const sorted = Object.values(this.state.totals).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return (a.bestReactionMs ?? 9999) - (b.bestReactionMs ?? 9999);
    });

    const isDraw = sorted.length >= 2 && this.state.winnerPlayerId === null;
    return {
      isDraw,
      rankings: sorted.map((t, idx) => {
        const avg =
          t.validReactions.length > 0
            ? `${Math.round(t.validReactions.reduce((a, b) => a + b, 0) / t.validReactions.length)}ms`
            : 'N/A';
        const isWinner = !isDraw && t.playerId === this.state.winnerPlayerId;
        return {
          playerId: t.playerId,
          rank: idx + 1,
          score: t.totalScore,
          isWinner,
          stats: {
            'Best ms': t.bestReactionMs !== null ? `${t.bestReactionMs}ms` : 'N/A',
            'Avg ms': avg,
            'False Starts': t.falseStarts,
          },
        };
      }),
    };
  }

  private clearTimers(): void {
    if (this.signalTimer) clearTimeout(this.signalTimer);
    if (this.roundCapTimer) clearTimeout(this.roundCapTimer);
    if (this.nextRoundTimer) clearTimeout(this.nextRoundTimer);
    for (const bt of this.botTimers) clearTimeout(bt);
    this.signalTimer = null;
    this.roundCapTimer = null;
    this.nextRoundTimer = null;
    this.botTimers = [];
  }

  public dispose(): void {
    this.clearTimers();
  }
}
