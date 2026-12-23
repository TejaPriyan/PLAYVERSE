import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type DiscColor = 'R' | 'Y';

export interface ConnectFourState {
  rows: number;
  cols: number;
  grid: (DiscColor | null)[][]; // [row 0=top .. 5=bottom][col 0..6]
  colorByPlayer: Record<string, DiscColor>;
  playerByColor: Record<DiscColor, string>;
  currentTurnColor: DiscColor;
  currentTurnPlayerId: string;
  turnDeadlineTs: number;
  moveCount: number;
  lastMove: { row: number; col: number; color: DiscColor } | null;
  winningCells: [number, number][] | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
}

export class ConnectFourEngine implements ServerGameInstance {
  public readonly gameId = 'connect-four';
  private state: ConnectFourState;
  private turnTimer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;
  private readonly turnDurationMs = 20000;

  constructor(private readonly ctx: ServerGameContext) {
    const p0 = ctx.players[0];
    const p1 = ctx.players[1] || ctx.players[0];
    const swap = ctx.matchNumber % 2 === 0;
    const redP = swap ? p1 : p0;
    const yelP = swap ? p0 : p1;

    this.state = {
      rows: 6,
      cols: 7,
      grid: Array.from({ length: 6 }, () => Array<DiscColor | null>(7).fill(null)),
      colorByPlayer: { [redP.id]: 'R', [yelP.id]: 'Y' },
      playerByColor: { R: redP.id, Y: yelP.id },
      currentTurnColor: 'R',
      currentTurnPlayerId: redP.id,
      turnDeadlineTs: Date.now() + this.turnDurationMs,
      moveCount: 0,
      lastMove: null,
      winningCells: null,
      winnerPlayerId: null,
      isDraw: false,
      finished: false,
    };
  }

  public start(): void {
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  public getStateForPlayer(): ConnectFourState {
    return this.state;
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.state.finished) return { ok: false, error: 'Match already finished.' };
    if (action !== 'drop_disc') return { ok: false, error: 'Invalid Connect 4 action.' };
    if (playerId !== this.state.currentTurnPlayerId) return { ok: false, error: 'Not your turn.' };

    const col = typeof data.col === 'number' ? Math.floor(data.col) : -1;
    if (col < 0 || col >= 7) return { ok: false, error: 'Invalid column.' };
    const row = this.findDropRow(col);
    if (row < 0) return { ok: false, error: 'Column is full.' };

    this.applyDrop(row, col);
    return { ok: true };
  }

  private findDropRow(col: number): number {
    for (let r = 5; r >= 0; r--) {
      if (this.state.grid[r][col] === null) return r;
    }
    return -1;
  }

  private applyDrop(row: number, col: number): void {
    const color = this.state.currentTurnColor;
    this.state.grid[row][col] = color;
    this.state.lastMove = { row, col, color };
    this.state.moveCount += 1;

    const winCells = this.checkFourInARow(row, col, color);
    if (winCells) {
      this.state.winningCells = winCells;
      this.state.winnerPlayerId = this.state.playerByColor[color];
      this.state.finished = true;
      this.clearTimers();
      this.ctx.emitEvent('connect4_win', { winCells, color });
      this.ctx.emitState();
      this.ctx.onFinish();
      return;
    }

    if (this.state.moveCount >= 42) {
      this.state.isDraw = true;
      this.state.finished = true;
      this.clearTimers();
      this.ctx.emitState();
      this.ctx.onFinish();
      return;
    }

    const nextColor: DiscColor = color === 'R' ? 'Y' : 'R';
    this.state.currentTurnColor = nextColor;
    this.state.currentTurnPlayerId = this.state.playerByColor[nextColor];
    this.state.turnDeadlineTs = Date.now() + this.turnDurationMs;

    this.ctx.emitEvent('disc_dropped', { row, col, color });
    this.scheduleTurnTimer();
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  private checkFourInARow(row: number, col: number, color: DiscColor): [number, number][] | null {
    const dirs: [number, number][] = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    for (const [dr, dc] of dirs) {
      const cells: [number, number][] = [[row, col]];
      for (const sign of [1, -1]) {
        let r = row + dr * sign;
        let c = col + dc * sign;
        while (r >= 0 && r < 6 && c >= 0 && c < 7 && this.state.grid[r][c] === color) {
          cells.push([r, c]);
          r += dr * sign;
          c += dc * sign;
        }
      }
      if (cells.length >= 4) return cells.slice(0, 4);
    }
    return null;
  }

  private scheduleTurnTimer(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.state.finished) return;
    this.turnTimer = setTimeout(() => {
      if (this.state.finished) return;
      const legalCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => this.findDropRow(c) >= 0);
      if (legalCols.length > 0) {
        const col = legalCols[0];
        this.applyDrop(this.findDropRow(col), col);
      }
    }, this.turnDurationMs);
  }

  private scheduleBotIfNeeded(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.state.finished) return;
    const p = this.ctx.players.find((pl) => pl.id === this.state.currentTurnPlayerId);
    if (!p || !p.isBot) return;

    this.botTimer = setTimeout(() => {
      if (this.state.finished) return;
      const col = this.pickSmartCol(this.state.currentTurnColor);
      if (col >= 0) this.applyDrop(this.findDropRow(col), col);
    }, 600);
  }

  private pickSmartCol(botColor: DiscColor): number {
    const oppColor: DiscColor = botColor === 'R' ? 'Y' : 'R';
    const validCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => this.findDropRow(c) >= 0);
    // Win immediately if possible
    for (const c of validCols) {
      const r = this.findDropRow(c);
      this.state.grid[r][c] = botColor;
      const wins = this.checkFourInARow(r, c, botColor);
      this.state.grid[r][c] = null;
      if (wins) return c;
    }
    // Block opponent immediate win
    for (const c of validCols) {
      const r = this.findDropRow(c);
      this.state.grid[r][c] = oppColor;
      const oppWins = this.checkFourInARow(r, c, oppColor);
      this.state.grid[r][c] = null;
      if (oppWins) return c;
    }
    return validCols[0] ?? -1;
  }

  public onPlayerDisconnect(): void {}
  public onPlayerReconnect(): void {}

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
        score: this.state.isDraw ? 60 : isWinner ? 140 : 20,
        isWinner,
        stats: {
          Discs: Math.ceil(this.state.moveCount / 2),
          Color: this.state.colorByPlayer[p.id] === 'R' ? 'Pink-Red' : 'Cyan-Gold',
        },
      };
    });
    rankings.sort((a, b) => a.rank - b.rank);
    return { isDraw: this.state.isDraw, rankings };
  }

  private clearTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.turnTimer = null;
    this.botTimer = null;
  }

  public dispose(): void {
    this.clearTimers();
  }
}
