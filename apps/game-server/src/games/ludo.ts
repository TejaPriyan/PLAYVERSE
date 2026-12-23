import crypto from 'node:crypto';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export const LUDO_START_OFFSET: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const LUDO_SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];
const SAFE_SET = new Set<number>(LUDO_SAFE_SQUARES);

export interface LudoPlayerState {
  playerId: string;
  color: LudoColor;
  tokens: [number, number, number, number]; // -1 = yard, 0..50 = ring, 51..55 = home stretch, 56 = home finished
  finishedCount: number;
  captures: number;
}

export interface LudoPublicState {
  players: LudoPlayerState[];
  tokensToWin: number;
  activePlayerIndex: number;
  currentTurnPlayerId: string;
  phase: 'roll' | 'move' | 'passing' | 'finished';
  lastDice: number | null;
  consecutiveSixes: number;
  legalTokenIndices: number[];
  lastEventText: string;
  turnDeadlineTs: number;
  winnerPlayerId: string | null;
  finished: boolean;
}

export function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (LUDO_START_OFFSET[color] + progress) % 52;
}

export class LudoEngine implements ServerGameInstance {
  public readonly gameId = 'ludo';
  private state: LudoPublicState;
  private turnTimer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;
  private autoPassTimer: NodeJS.Timeout | null = null;
  private readonly turnDurationMs = 20000;

  constructor(private readonly ctx: ServerGameContext) {
    const count = Math.min(4, Math.max(2, ctx.players.length));
    const colorOrder: LudoColor[] =
      count === 2 ? ['red', 'yellow'] : ['red', 'green', 'yellow', 'blue'];

    let tokensToWin = Number(ctx.settings.customOptions.tokensToWin) || 2;
    if (ctx.settings.modeId === 'classic-4') tokensToWin = 4;
    tokensToWin = Math.max(1, Math.min(4, tokensToWin));

    const ludoPlayers: LudoPlayerState[] = ctx.players.slice(0, 4).map((p, idx) => ({
      playerId: p.id,
      color: colorOrder[idx],
      tokens: [-1, -1, -1, -1],
      finishedCount: 0,
      captures: 0,
    }));

    this.state = {
      players: ludoPlayers,
      tokensToWin,
      activePlayerIndex: 0,
      currentTurnPlayerId: ludoPlayers[0].playerId,
      phase: 'roll',
      lastDice: null,
      consecutiveSixes: 0,
      legalTokenIndices: [],
      lastEventText: 'Match started! Roll a 6 to deploy from base.',
      turnDeadlineTs: Date.now() + this.turnDurationMs,
      winnerPlayerId: null,
      finished: false,
    };
  }

  public start(): void {
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  public getStateForPlayer(): LudoPublicState {
    return this.state;
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.state.finished) return { ok: false, error: 'Ludo match already finished.' };
    if (playerId !== this.state.currentTurnPlayerId) {
      return { ok: false, error: 'Not your turn.' };
    }

    if (action === 'roll_dice') {
      if (this.state.phase !== 'roll') {
        return { ok: false, error: 'You must move a token before rolling again.' };
      }
      // Allow deterministic test override ONLY in unit test env when passed via internal helper if needed; never from untrusted client!
      this.performRoll();
      return { ok: true };
    }

    if (action === 'move_token') {
      if (this.state.phase !== 'move') {
        return { ok: false, error: 'Roll the dice first.' };
      }
      const tokenIndex = typeof data.tokenIndex === 'number' ? Math.floor(data.tokenIndex) : -1;
      if (!this.state.legalTokenIndices.includes(tokenIndex)) {
        return { ok: false, error: 'Illegal token move.' };
      }
      this.performTokenMove(tokenIndex);
      return { ok: true };
    }

    return { ok: false, error: 'Unsupported Ludo action.' };
  }

  public performRoll(forcedDiceForUnitTest?: number): void {
    if (this.state.finished || this.state.phase !== 'roll') return;
    const dice =
      typeof forcedDiceForUnitTest === 'number'
        ? forcedDiceForUnitTest
        : crypto.randomInt(1, 7);

    this.state.lastDice = dice;
    const active = this.state.players[this.state.activePlayerIndex];
    const pName = this.getPlayerName(active.playerId);

    if (dice === 6) {
      this.state.consecutiveSixes += 1;
      if (this.state.consecutiveSixes >= 3) {
        this.state.lastEventText = `${pName} rolled three 6s in a row — turn forfeited!`;
        this.ctx.emitEvent('ludo_dice', { dice, forfeited: true });
        this.advanceToNextPlayer();
        this.ctx.emitState();
        return;
      }
    } else {
      this.state.consecutiveSixes = 0;
    }

    const legal: number[] = [];
    active.tokens.forEach((pos, idx) => {
      if (pos === -1 && dice === 6) {
        legal.push(idx);
      } else if (pos >= 0 && pos < 56 && pos + dice <= 56) {
        legal.push(idx);
      }
    });

    this.state.legalTokenIndices = legal;
    this.ctx.emitEvent('ludo_dice', { dice, playerId: active.playerId });

    if (legal.length === 0) {
      this.state.phase = 'passing';
      this.state.lastEventText = `${pName} rolled ${dice} — no legal moves.`;
      this.clearTimers();
      this.ctx.emitState();
      this.autoPassTimer = setTimeout(() => {
        if (this.state.finished) return;
        this.advanceToNextPlayer();
        this.ctx.emitState();
      }, 650);
      return;
    }

    this.state.phase = 'move';
    this.state.lastEventText = `${pName} rolled ${dice}! Choose a token.`;
    this.state.turnDeadlineTs = Date.now() + this.turnDurationMs;
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  public performTokenMove(tokenIndex: number): void {
    const active = this.state.players[this.state.activePlayerIndex];
    const dice = this.state.lastDice || 1;
    const oldPos = active.tokens[tokenIndex];
    const newPos = oldPos === -1 ? 0 : oldPos + dice;
    active.tokens[tokenIndex] = newPos;

    const pName = this.getPlayerName(active.playerId);
    let grantBonusTurn = dice === 6;
    let eventDetails = `${pName} advanced a ${active.color} token.`;

    // Check capture on main ring
    const globalIdx = getGlobalTrackIndex(active.color, newPos);
    if (globalIdx !== null && !SAFE_SET.has(globalIdx)) {
      let capturedCount = 0;
      for (const other of this.state.players) {
        if (other.playerId === active.playerId) continue;
        other.tokens.forEach((otherPos, oIdx) => {
          const otherGlobal = getGlobalTrackIndex(other.color, otherPos);
          if (otherGlobal === globalIdx) {
            other.tokens[oIdx] = -1;
            capturedCount += 1;
          }
        });
      }
      if (capturedCount > 0) {
        active.captures += capturedCount;
        grantBonusTurn = true;
        eventDetails = `${pName} captured ${capturedCount} opponent token${capturedCount > 1 ? 's' : ''}! Bonus roll!`;
        this.ctx.emitEvent('ludo_capture', {
          byPlayerId: active.playerId,
          square: globalIdx,
          count: capturedCount,
        });
      }
    }

    if (newPos === 56) {
      active.finishedCount = active.tokens.filter((t) => t === 56).length;
      grantBonusTurn = true;
      eventDetails = `${pName} brought a token HOME (${active.finishedCount}/${this.state.tokensToWin})!`;
      this.ctx.emitEvent('ludo_home', { playerId: active.playerId });

      if (active.finishedCount >= this.state.tokensToWin) {
        this.state.winnerPlayerId = active.playerId;
        this.state.phase = 'finished';
        this.state.finished = true;
        this.state.legalTokenIndices = [];
        this.state.lastEventText = `${pName} wins Ludo Royale!`;
        this.clearTimers();
        this.ctx.emitState();
        this.ctx.onFinish();
        return;
      }
    } else if (oldPos === -1) {
      eventDetails = `${pName} deployed a ${active.color} token onto the track!`;
    }

    this.state.lastEventText = eventDetails;
    this.state.legalTokenIndices = [];

    if (grantBonusTurn) {
      this.state.phase = 'roll';
      this.state.turnDeadlineTs = Date.now() + this.turnDurationMs;
      this.scheduleTurnTimer();
      this.scheduleBotIfNeeded();
      this.ctx.emitState();
    } else {
      this.advanceToNextPlayer();
      this.ctx.emitState();
    }
  }

  private advanceToNextPlayer(): void {
    this.state.activePlayerIndex = (this.state.activePlayerIndex + 1) % this.state.players.length;
    this.state.currentTurnPlayerId = this.state.players[this.state.activePlayerIndex].playerId;
    this.state.phase = 'roll';
    this.state.consecutiveSixes = 0;
    this.state.legalTokenIndices = [];
    this.state.turnDeadlineTs = Date.now() + this.turnDurationMs;
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
  }

  private scheduleTurnTimer(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.state.finished) return;
    this.turnTimer = setTimeout(() => {
      if (this.state.finished) return;
      if (this.state.phase === 'roll') {
        this.performRoll();
      } else if (this.state.phase === 'move' && this.state.legalTokenIndices.length > 0) {
        const chosen = this.chooseSmartToken();
        this.performTokenMove(chosen);
      }
    }, this.turnDurationMs);
  }

  private scheduleBotIfNeeded(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.state.finished) return;
    const roomPlayer = this.ctx.players.find((p) => p.id === this.state.currentTurnPlayerId);
    if (!roomPlayer || !roomPlayer.isBot) return;

    this.botTimer = setTimeout(() => {
      if (this.state.finished) return;
      if (this.state.phase === 'roll') {
        this.performRoll();
      } else if (this.state.phase === 'move' && this.state.legalTokenIndices.length > 0) {
        this.performTokenMove(this.chooseSmartToken());
      }
    }, 550);
  }

  private chooseSmartToken(): number {
    const active = this.state.players[this.state.activePlayerIndex];
    const dice = this.state.lastDice || 1;
    let bestIdx = this.state.legalTokenIndices[0];
    let bestScore = -9999;

    for (const idx of this.state.legalTokenIndices) {
      const cur = active.tokens[idx];
      const next = cur === -1 ? 0 : cur + dice;
      let score = next * 2;
      if (next === 56) score += 500;
      if (cur === -1 && dice === 6) score += 180;
      const gIdx = getGlobalTrackIndex(active.color, next);
      if (gIdx !== null && !SAFE_SET.has(gIdx)) {
        for (const other of this.state.players) {
          if (other.playerId === active.playerId) continue;
          if (other.tokens.some((op) => getGlobalTrackIndex(other.color, op) === gIdx)) {
            score += 400;
          }
        }
      }
      if (gIdx !== null && SAFE_SET.has(gIdx)) score += 60;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }

  private getPlayerName(playerId: string): string {
    return this.ctx.players.find((p) => p.id === playerId)?.displayName || 'Player';
  }

  public onPlayerDisconnect(): void {}
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.state.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.state.finished) return null;
    const scored = this.state.players.map((lp) => {
      const progressSum = lp.tokens.reduce((acc, t) => acc + Math.max(0, t + 1), 0);
      const isWinner = lp.playerId === this.state.winnerPlayerId;
      const score = (isWinner ? 500 : 0) + lp.finishedCount * 100 + lp.captures * 40 + progressSum;
      return {
        playerId: lp.playerId,
        isWinner,
        score,
        stats: {
          Color: lp.color.toUpperCase(),
          Home: `${lp.finishedCount}/${this.state.tokensToWin}`,
          Captures: lp.captures,
        },
      };
    });

    scored.sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
      return b.score - a.score;
    });

    return {
      isDraw: false,
      rankings: scored.map((s, idx) => ({
        playerId: s.playerId,
        rank: idx + 1,
        score: s.score,
        isWinner: s.isWinner,
        stats: s.stats,
      })),
    };
  }

  private clearTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.autoPassTimer) clearTimeout(this.autoPassTimer);
    this.turnTimer = null;
    this.botTimer = null;
    this.autoPassTimer = null;
  }

  public dispose(): void {
    this.clearTimers();
  }
}
