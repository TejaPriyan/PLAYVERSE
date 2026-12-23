import { Chess } from 'chess.js';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type ChessSide = 'w' | 'b';

export interface ChessPublicState {
  fen: string;
  turn: ChessSide;
  currentTurnPlayerId: string;
  whitePlayerId: string;
  blackPlayerId: string;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  inCheck: boolean;
  moveHistorySan: string[];
  lastMove: { from: string; to: string } | null;
  drawOfferedBy: string | null;
  endReason: string | null;
  winnerPlayerId: string | null;
  isDraw: boolean;
  finished: boolean;
}

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export class ChessEngine implements ServerGameInstance {
  public readonly gameId = 'chess';
  private chess = new Chess();
  private whitePlayerId: string;
  private blackPlayerId: string;
  private whiteRemainingMs: number;
  private blackRemainingMs: number;
  private lastTickTs = Date.now();
  private lastMove: { from: string; to: string } | null = null;
  private drawOfferedBy: string | null = null;
  private endReason: string | null = null;
  private winnerPlayerId: string | null = null;
  private isDraw = false;
  private finished = false;
  private clockInterval: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;

  constructor(private readonly ctx: ServerGameContext) {
    const p0 = ctx.players[0];
    const p1 = ctx.players[1] || ctx.players[0];
    const swap = ctx.matchNumber % 2 === 0;
    this.whitePlayerId = swap ? p1.id : p0.id;
    this.blackPlayerId = swap ? p0.id : p1.id;

    let clockSec = Number(ctx.settings.customOptions.clockSeconds) || 300;
    if (ctx.settings.modeId === 'blitz-3m') clockSec = 180;
    if (ctx.settings.modeId === 'classical-10m') clockSec = 600;
    const ms = Math.max(30, Math.min(1800, clockSec)) * 1000;
    this.whiteRemainingMs = ms;
    this.blackRemainingMs = ms;
  }

  public start(): void {
    this.lastTickTs = Date.now();
    this.clockInterval = setInterval(() => this.tickClocks(), 500);
    this.scheduleBotIfNeeded();
    this.ctx.emitState();
  }

  private tickClocks(): void {
    if (this.finished) return;
    const now = Date.now();
    const elapsed = Math.max(0, now - this.lastTickTs);
    this.lastTickTs = now;

    if (this.chess.turn() === 'w') {
      this.whiteRemainingMs = Math.max(0, this.whiteRemainingMs - elapsed);
      if (this.whiteRemainingMs <= 0) {
        this.finishGame(this.blackPlayerId, false, 'White ran out of time');
      }
    } else {
      this.blackRemainingMs = Math.max(0, this.blackRemainingMs - elapsed);
      if (this.blackRemainingMs <= 0) {
        this.finishGame(this.whitePlayerId, false, 'Black ran out of time');
      }
    }
  }

  public getStateForPlayer(): ChessPublicState {
    this.tickClocks();
    const turn = this.chess.turn();
    return {
      fen: this.chess.fen(),
      turn,
      currentTurnPlayerId: turn === 'w' ? this.whitePlayerId : this.blackPlayerId,
      whitePlayerId: this.whitePlayerId,
      blackPlayerId: this.blackPlayerId,
      whiteRemainingMs: Math.round(this.whiteRemainingMs),
      blackRemainingMs: Math.round(this.blackRemainingMs),
      inCheck: this.chess.inCheck(),
      moveHistorySan: this.chess.history(),
      lastMove: this.lastMove,
      drawOfferedBy: this.drawOfferedBy,
      endReason: this.endReason,
      winnerPlayerId: this.winnerPlayerId,
      isDraw: this.isDraw,
      finished: this.finished,
    };
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.finished) return { ok: false, error: 'Chess match has ended.' };
    if (playerId !== this.whitePlayerId && playerId !== this.blackPlayerId) {
      return { ok: false, error: 'Spectators cannot make moves.' };
    }

    if (action === 'resign') {
      const winner = playerId === this.whitePlayerId ? this.blackPlayerId : this.whitePlayerId;
      this.finishGame(winner, false, 'Resignation');
      return { ok: true };
    }

    if (action === 'offer_draw') {
      this.drawOfferedBy = playerId;
      // If opponent is bot, decline unless material equal & >40 moves
      const oppId = playerId === this.whitePlayerId ? this.blackPlayerId : this.whitePlayerId;
      const opp = this.ctx.players.find((p) => p.id === oppId);
      if (opp?.isBot) {
        this.drawOfferedBy = null;
      }
      this.ctx.emitState();
      return { ok: true };
    }

    if (action === 'accept_draw') {
      if (!this.drawOfferedBy || this.drawOfferedBy === playerId) {
        return { ok: false, error: 'No pending draw offer from opponent.' };
      }
      this.finishGame(null, true, 'Draw by mutual agreement');
      return { ok: true };
    }

    if (action === 'decline_draw') {
      this.drawOfferedBy = null;
      this.ctx.emitState();
      return { ok: true };
    }

    if (action !== 'move') {
      return { ok: false, error: 'Unsupported chess action.' };
    }

    const expectedPlayer = this.chess.turn() === 'w' ? this.whitePlayerId : this.blackPlayerId;
    if (playerId !== expectedPlayer) {
      return { ok: false, error: 'Not your turn.' };
    }

    const from = typeof data.from === 'string' ? data.from : '';
    const to = typeof data.to === 'string' ? data.to : '';
    const promotionRaw = typeof data.promotion === 'string' ? data.promotion.toLowerCase() : 'q';
    const promotion = ['q', 'r', 'b', 'n'].includes(promotionRaw) ? promotionRaw : 'q';

    this.tickClocks();
    if (this.finished) return { ok: false, error: 'Flagged on time.' };

    let moveResult;
    try {
      moveResult = this.chess.move({ from, to, promotion });
    } catch {
      return { ok: false, error: 'Illegal chess move.' };
    }

    if (!moveResult) {
      return { ok: false, error: 'Illegal chess move.' };
    }

    this.lastMove = { from: moveResult.from, to: moveResult.to };
    this.drawOfferedBy = null;
    this.lastTickTs = Date.now();

    this.ctx.emitEvent('chess_move', {
      san: moveResult.san,
      captured: moveResult.captured || null,
      inCheck: this.chess.inCheck(),
    });

    this.checkGameOverAfterMove();
    if (!this.finished) {
      this.scheduleBotIfNeeded();
      this.ctx.emitState();
    }
    return { ok: true };
  }

  private checkGameOverAfterMove(): void {
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? this.blackPlayerId : this.whitePlayerId;
      this.finishGame(winner, false, 'Checkmate');
      return;
    }
    if (this.chess.isStalemate()) {
      this.finishGame(null, true, 'Stalemate');
      return;
    }
    if (this.chess.isThreefoldRepetition()) {
      this.finishGame(null, true, 'Threefold repetition');
      return;
    }
    if (this.chess.isInsufficientMaterial()) {
      this.finishGame(null, true, 'Insufficient material');
      return;
    }
    if (this.chess.isDraw()) {
      this.finishGame(null, true, '50-move draw rule');
    }
  }

  private scheduleBotIfNeeded(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.finished) return;
    const activeId = this.chess.turn() === 'w' ? this.whitePlayerId : this.blackPlayerId;
    const player = this.ctx.players.find((p) => p.id === activeId);
    if (!player || !player.isBot) return;

    this.botTimer = setTimeout(() => {
      if (this.finished) return;
      const moves = this.chess.moves({ verbose: true });
      if (moves.length === 0) return;

      let best = moves[0];
      let bestScore = -999999;

      for (const mv of moves) {
        let score = Math.random() * 15;
        if (mv.captured) {
          score += (PIECE_VALUES[mv.captured] || 100) * 1.2 - (PIECE_VALUES[mv.piece] || 100) * 0.1;
        }
        if (mv.promotion) score += 800;
        if (['d4', 'd5', 'e4', 'e5'].includes(mv.to)) score += 35;

        this.chess.move(mv);
        if (this.chess.isCheckmate()) score += 100000;
        else if (this.chess.inCheck()) score += 45;
        this.chess.undo();

        if (score > bestScore) {
          bestScore = score;
          best = mv;
        }
      }

      this.handleAction(activeId, 'move', {
        from: best.from,
        to: best.to,
        promotion: best.promotion || 'q',
      });
    }, 650);
  }

  private finishGame(winnerId: string | null, isDraw: boolean, reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.winnerPlayerId = winnerId;
    this.isDraw = isDraw;
    this.endReason = reason;
    this.dispose();
    this.ctx.emitEvent('chess_end', { winnerId, isDraw, reason });
    this.ctx.emitState();
    this.ctx.onFinish();
  }

  public onPlayerDisconnect(): void {}
  public onPlayerReconnect(): void {}

  public isFinished(): boolean {
    return this.finished;
  }

  public getOutcome(): GameMatchOutcome | null {
    if (!this.finished) return null;
    const totalPlies = this.chess.history().length;
    const rankings = this.ctx.players.map((p) => {
      const isWinner = !this.isDraw && p.id === this.winnerPlayerId;
      const side = p.id === this.whitePlayerId ? 'White' : 'Black';
      return {
        playerId: p.id,
        rank: this.isDraw ? 1 : isWinner ? 1 : 2,
        score: this.isDraw ? 100 : isWinner ? 250 : 30,
        isWinner,
        stats: {
          Pieces: side,
          Moves: Math.ceil(totalPlies / 2),
          Outcome: this.endReason || 'Completed',
        },
      };
    });
    rankings.sort((a, b) => a.rank - b.rank);
    return { isDraw: this.isDraw, rankings };
  }

  public dispose(): void {
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }
}
