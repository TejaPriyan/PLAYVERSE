import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

const WIN_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export type Mark = 'X' | 'O';

export interface TicTacToeState {
  board: (Mark | null)[];
  marksByPlayer: Record<string, Mark>;
  playerByMark: Record<Mark, string>;
  currentTurnMark: Mark;
  currentTurnPlayerId: string;
  turnDeadlineTs: number;
  turnDurationMs: number;
  moveCount: number;
  winningLine: number[] | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
  lastMoveIndex: number | null;
}

export class TicTacToeEngine implements ServerGameInstance {
  public readonly gameId = 'tic-tac-toe';
  private state: TicTacToeState;
  private turnTimer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;

  constructor(private readonly ctx: ServerGameContext) {
    const p0 = ctx.players[0];
    const p1 = ctx.players[1] || ctx.players[0];
    const swap = ctx.matchNumber % 2 === 0;
    const xPlayer = swap ? p1 : p0;
    const oPlayer = swap ? p0 : p1;

    const configuredSec = Number(ctx.settings.customOptions.turnSeconds) || (ctx.settings.modeId === 'blitz' ? 10 : 20);
    const turnDurationMs = Math.max(5, Math.min(60, configuredSec)) * 1000;

    this.state = {
      board: Array(9).fill(null),
      marksByPlayer: {
        [xPlayer.id]: 'X',
        [oPlayer.id]: 'O',
      },
      playerByMark: {
        X: xPlayer.id,
        O: oPlayer.id,
      },
      currentTurnMark: 'X',
      currentTurnPlayerId: xPlayer.id,
      turnDeadlineTs: Date.now() + turnDurationMs,
      turnDurationMs,
      moveCount: 0,
      winningLine: null,
      winnerPlayerId: null,
      isDraw: false,
      finished: false,
      lastMoveIndex: null,
    };
  }

  public start(): void {
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  public getStateForPlayer(_playerId: string | null): TicTacToeState {
    return this.state;
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.state.finished) {
      return { ok: false, error: 'Match has already finished.' };
    }
    if (action !== 'place_mark') {
      return { ok: false, error: 'Unsupported Tic-Tac-Toe action.' };
    }
    if (playerId !== this.state.currentTurnPlayerId) {
      return { ok: false, error: 'Not your turn.' };
    }
    const index = typeof data.index === 'number' ? Math.floor(data.index) : -1;
    if (index < 0 || index > 8) {
      return { ok: false, error: 'Cell index must be between 0 and 8.' };
    }
    if (this.state.board[index] !== null) {
      return { ok: false, error: 'That cell is already occupied.' };
    }

    this.applyMove(index);
    return { ok: true };
  }

  private applyMove(index: number): void {
    const mark = this.state.currentTurnMark;
    this.state.board[index] = mark;
    this.state.lastMoveIndex = index;
    this.state.moveCount += 1;

    for (const [a, b, c] of WIN_LINES) {
      if (
        this.state.board[a] === mark &&
        this.state.board[b] === mark &&
        this.state.board[c] === mark
      ) {
        this.state.winningLine = [a, b, c];
        this.state.winnerPlayerId = this.state.playerByMark[mark];
        this.state.finished = true;
        this.clearTimers();
        this.ctx.emitEvent('victory_line', { line: [a, b, c], mark });
        this.ctx.emitState();
        this.ctx.onFinish();
        return;
      }
    }

    if (this.state.moveCount >= 9) {
      this.state.isDraw = true;
      this.state.finished = true;
      this.clearTimers();
      this.ctx.emitState();
      this.ctx.onFinish();
      return;
    }

    const nextMark: Mark = mark === 'X' ? 'O' : 'X';
    this.state.currentTurnMark = nextMark;
    this.state.currentTurnPlayerId = this.state.playerByMark[nextMark];
    this.state.turnDeadlineTs = Date.now() + this.state.turnDurationMs;

    this.ctx.emitEvent('mark_placed', { index, mark });
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  private scheduleTurnTimer(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.state.finished) return;
    this.turnTimer = setTimeout(() => {
      if (this.state.finished) return;
      const openIndices = this.state.board
        .map((v, idx) => (v === null ? idx : -1))
        .filter((idx) => idx >= 0);
      if (openIndices.length > 0) {
        const chosen = openIndices[Math.floor(Math.random() * openIndices.length)];
        this.applyMove(chosen);
      }
    }, this.state.turnDurationMs);
  }

  private scheduleBotIfNeeded(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.state.finished) return;
    const activePlayer = this.ctx.players.find((p) => p.id === this.state.currentTurnPlayerId);
    if (!activePlayer || !activePlayer.isBot) return;

    this.botTimer = setTimeout(() => {
      if (this.state.finished) return;
      const move = this.pickSmartMove(this.state.currentTurnMark);
      if (move >= 0) this.applyMove(move);
    }, 550);
  }

  private pickSmartMove(botMark: Mark): number {
    const oppMark: Mark = botMark === 'X' ? 'O' : 'X';
    const b = this.state.board;
    // 1. Immediate win
    for (const [x, y, z] of WIN_LINES) {
      const vals = [b[x], b[y], b[z]];
      if (vals.filter((v) => v === botMark).length === 2 && vals.includes(null)) {
        return [x, y, z][vals.indexOf(null)];
      }
    }
    // 2. Block opponent win
    for (const [x, y, z] of WIN_LINES) {
      const vals = [b[x], b[y], b[z]];
      if (vals.filter((v) => v === oppMark).length === 2 && vals.includes(null)) {
        return [x, y, z][vals.indexOf(null)];
      }
    }
    // 3. Center or corners
    if (b[4] === null) return 4;
    const corners = [0, 2, 6, 8].filter((i) => b[i] === null);
    if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
    const open = b.map((v, idx) => (v === null ? idx : -1)).filter((i) => i >= 0);
    return open.length > 0 ? open[0] : -1;
  }

  public onPlayerDisconnect(_playerId: string): void {}
  public onPlayerReconnect(_playerId: string): void {}

  public isFinished(): boolean {
    return this.state.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.state.finished) return null;
    const rankings = this.ctx.players.map((p) => {
      const isWinner = !this.state.isDraw && p.id === this.state.winnerPlayerId;
      return {
        playerId: p.id,
        rank: this.state.isDraw ? 1 : isWinner ? 1 : 2,
        score: this.state.isDraw ? 50 : isWinner ? 100 : 10,
        isWinner,
        stats: {
          Mark: this.state.marksByPlayer[p.id] || '-',
          Moves: Math.ceil(this.state.moveCount / 2),
        },
      };
    });
    rankings.sort((a, b) => a.rank - b.rank);
    return { isDraw: this.state.isDraw, rankings };
  }

  private clearTimers(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  public dispose(): void {
    this.clearTimers();
  }
}
