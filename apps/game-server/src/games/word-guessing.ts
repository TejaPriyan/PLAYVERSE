import crypto from 'node:crypto';
import type { GameMatchOutcome, ServerGameContext, ServerGameInstance } from './engine-interface.js';

export type TileEval = 'correct' | 'present' | 'absent';

const TARGET_WORDS = [
  'CRANE', 'SLATE', 'AUDIO', 'REACT', 'PIXEL', 'CYBER', 'ORBIT', 'PRISM', 'FLAME', 'QUEST',
  'SPARK', 'NEXUS', 'CROWN', 'BRAVE', 'LIGHT', 'STORM', 'WORLD', 'GHOST', 'MAGIC', 'POWER',
  'LASER', 'SOLAR', 'LUNAR', 'COMET', 'PULSE', 'ARENA', 'DRIFT', 'BLAZE', 'HYPER', 'SCORE',
  'CHESS', 'BOARD', 'MATCH', 'RIVAL', 'SPEED', 'FLASH', 'SOUND', 'SPACE', 'OCEAN', 'TIGER',
  'EAGLE', 'ROBOT', 'LOGIC', 'BRAIN', 'SMART', 'PRIME', 'NOBLE', 'ULTRA', 'TURBO', 'FROST',
  'CLOUD', 'HEART', 'SMILE', 'DREAM', 'TRACK', 'MEDAL', 'TORCH', 'GLORY', 'VALOR', 'STEEL',
].filter((w) => w.length === 5);

export function evaluateWordGuess(guess: string, secret: string): TileEval[] {
  const result: TileEval[] = Array(5).fill('absent');
  const remainingCounts: Record<string, number> = {};

  for (let i = 0; i < 5; i++) {
    const s = secret[i];
    if (guess[i] === s) {
      result[i] = 'correct';
    } else {
      remainingCounts[s] = (remainingCounts[s] || 0) + 1;
    }
  }

  for (let i = 0; i < 5; i++) {
    if (result[i] === 'correct') continue;
    const g = guess[i];
    if ((remainingCounts[g] || 0) > 0) {
      result[i] = 'present';
      remainingCounts[g] -= 1;
    }
  }
  return result;
}

export function isPlausibleFiveLetterWord(word: string): boolean {
  if (!/^[A-Z]{5}$/.test(word)) return false;
  if (TARGET_WORDS.includes(word)) return true;
  // Must contain at least one vowel (A, E, I, O, U, Y)
  if (!/[AEIOUY]/.test(word)) return false;
  // Reject 3+ identical consecutive letters (e.g. AAAAA, ZZZAB)
  if (/(.)\1\1/.test(word)) return false;
  // Reject keyboard mash rows without realistic bigrams
  if (['QWERT', 'ASDFG', 'ZXCVB', 'POIUY'].includes(word)) return false;
  return true;
}

interface InternalPlayerBoard {
  playerId: string;
  guesses: { word: string; evals: TileEval[] }[];
  hints: Record<number, string>;
  hintsUsed: number;
  solved: boolean;
  solvedAtMs: number | null;
  exhausted: boolean;
  score: number;
}

export interface WordGuessingViewForPlayer {
  maxAttempts: number;
  deadlineTs: number;
  myGuesses: { word: string; evals: TileEval[] }[];
  myHints: Record<number, string>;
  myHintsUsed: number;
  mySolved: boolean;
  myScore: number;
  opponents: {
    playerId: string;
    attemptCount: number;
    solved: boolean;
    exhausted: boolean;
    score: number;
    colorGrid: TileEval[][];
  }[];
  revealedSecretWord: string | null; // ONLY non-null once finished === true!
  winnerPlayerId: string | null;
  finished: boolean;
}

export class WordGuessingEngine implements ServerGameInstance {
  public readonly gameId = 'word-guessing';
  private readonly secretWord: string;
  private readonly maxAttempts = 6;
  private readonly startedAtMs = Date.now();
  private deadlineTs: number;
  private boards = new Map<string, InternalPlayerBoard>();
  private winnerPlayerId: string | null = null;
  private finished = false;
  private roundTimer: NodeJS.Timeout | null = null;
  private botInterval: NodeJS.Timeout | null = null;

  constructor(private readonly ctx: ServerGameContext, forcedWordForTest?: string) {
    this.secretWord =
      forcedWordForTest || TARGET_WORDS[crypto.randomInt(0, TARGET_WORDS.length)];
    this.deadlineTs = Date.now() + 180000;

    for (const p of ctx.players) {
      this.boards.set(p.id, {
        playerId: p.id,
        guesses: [],
        hints: {},
        hintsUsed: 0,
        solved: false,
        solvedAtMs: null,
        exhausted: false,
        score: 0,
      });
    }
  }

  public start(): void {
    this.scheduleDeadline(180000);
    this.startBotsIfAny();
    this.ctx.emitState();
  }

  private scheduleDeadline(remainingMs: number): void {
    if (this.roundTimer) clearTimeout(this.roundTimer);
    this.deadlineTs = Date.now() + remainingMs;
    this.roundTimer = setTimeout(() => {
      if (!this.finished) this.finishGame();
    }, remainingMs);
  }

  private startBotsIfAny(): void {
    const bots = this.ctx.players.filter((p) => p.isBot);
    if (bots.length === 0) return;

    this.botInterval = setInterval(() => {
      if (this.finished) return;
      for (const b of bots) {
        const board = this.boards.get(b.id);
        if (!board || board.solved || board.exhausted) continue;
        if (Math.random() < 0.35) {
          const attemptIdx = board.guesses.length;
          // Bot gradually converges by attempt 4-5
          const pick =
            attemptIdx >= 4 && Math.random() < 0.55
              ? this.secretWord
              : TARGET_WORDS[crypto.randomInt(0, TARGET_WORDS.length)];
          this.handleAction(b.id, 'submit_word', { word: pick });
        }
      }
    }, 3800);
  }

  public getStateForPlayer(playerId: string | null): WordGuessingViewForPlayer {
    const myBoard = playerId ? this.boards.get(playerId) : undefined;
    const opponents = Array.from(this.boards.values()).map((b) => ({
      playerId: b.playerId,
      attemptCount: b.guesses.length,
      solved: b.solved,
      exhausted: b.exhausted,
      score: b.score,
      colorGrid: b.guesses.map((g) => g.evals),
    }));

    return {
      maxAttempts: this.maxAttempts,
      deadlineTs: this.deadlineTs,
      myGuesses: myBoard ? myBoard.guesses : [],
      myHints: myBoard ? myBoard.hints : {},
      myHintsUsed: myBoard ? myBoard.hintsUsed : 0,
      mySolved: myBoard ? myBoard.solved : false,
      myScore: myBoard ? myBoard.score : 0,
      opponents,
      revealedSecretWord: this.finished ? this.secretWord : null,
      winnerPlayerId: this.winnerPlayerId,
      finished: this.finished,
    };
  }

  public handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string } {
    if (this.finished) return { ok: false, error: 'Cipher round has ended.' };
    const board = this.boards.get(playerId);
    if (!board) return { ok: false, error: 'Not an active player.' };
    if (board.solved || board.exhausted) {
      return { ok: false, error: 'You have already completed your attempts.' };
    }

    if (action === 'use_hint') {
      if (board.hintsUsed >= 2) {
        return { ok: false, error: 'Maximum of 2 hints per match.' };
      }
      const unrevealed: number[] = [];
      for (let i = 0; i < 5; i++) {
        const alreadyGreen = board.guesses.some((g) => g.evals[i] === 'correct');
        if (!alreadyGreen && !board.hints[i]) unrevealed.push(i);
      }
      if (unrevealed.length === 0) {
        return { ok: false, error: 'All positions are already known!' };
      }
      const chosenIdx = unrevealed[crypto.randomInt(0, unrevealed.length)];
      board.hints[chosenIdx] = this.secretWord[chosenIdx];
      board.hintsUsed += 1;
      this.ctx.emitState();
      return { ok: true };
    }

    if (action === 'submit_word') {
      const raw = typeof data.word === 'string' ? data.word.trim().toUpperCase() : '';
      if (raw.length !== 5 || !/^[A-Z]{5}$/.test(raw)) {
        return { ok: false, error: 'Enter a 5-letter English word (A–Z).' };
      }
      if (!isPlausibleFiveLetterWord(raw)) {
        return { ok: false, error: 'Not a recognized valid 5-letter word.' };
      }
      if (board.guesses.some((g) => g.word === raw)) {
        return { ok: false, error: 'You already guessed that word.' };
      }

      const evals = evaluateWordGuess(raw, this.secretWord);
      board.guesses.push({ word: raw, evals });

      if (raw === this.secretWord) {
        board.solved = true;
        board.solvedAtMs = Date.now() - this.startedAtMs;
        const attemptNum = board.guesses.length;
        const speedBonus = Math.max(0, Math.round((this.deadlineTs - Date.now()) / 1000) * 2);
        board.score = Math.max(
          100,
          (7 - attemptNum) * 200 + speedBonus - board.hintsUsed * 150
        );

        this.ctx.emitEvent('word_solved', { playerId, attempts: attemptNum });

        // Shorten remaining clock to 30s hurry-up if more than 30s left
        const rem = this.deadlineTs - Date.now();
        if (rem > 30000) {
          this.scheduleDeadline(30000);
        }
      } else if (board.guesses.length >= this.maxAttempts) {
        board.exhausted = true;
        // Partial credit for correct/present tiles on best row
        const bestGreens = Math.max(
          0,
          ...board.guesses.map((g) => g.evals.filter((e) => e === 'correct').length)
        );
        board.score = Math.max(10, bestGreens * 30 - board.hintsUsed * 20);
      }

      this.checkAllCompleted();
      if (!this.finished) {
        this.ctx.emitState();
      }
      return { ok: true };
    }

    return { ok: false, error: 'Unsupported Cipher Word action.' };
  }

  private checkAllCompleted(): void {
    const allDone = Array.from(this.boards.values()).every((b) => b.solved || b.exhausted);
    if (allDone) {
      this.finishGame();
    }
  }

  private finishGame(): void {
    if (this.finished) return;
    this.finished = true;

    const sorted = Array.from(this.boards.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.solvedAtMs ?? 999999) - (b.solvedAtMs ?? 999999);
    });

    if (sorted.length > 0 && sorted[0].score > 0) {
      const top = sorted[0].score;
      const tied = sorted.filter((s) => s.score === top);
      if (tied.length === 1) {
        this.winnerPlayerId = tied[0].playerId;
      }
    }

    this.dispose();
    this.ctx.emitEvent('word_round_end', { secretWord: this.secretWord });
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
    const sorted = Array.from(this.boards.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.solvedAtMs ?? 999999) - (b.solvedAtMs ?? 999999);
    });
    const isDraw = sorted.length >= 2 && this.winnerPlayerId === null;

    return {
      isDraw,
      rankings: sorted.map((b, idx) => {
        const isWinner = !isDraw && b.playerId === this.winnerPlayerId;
        return {
          playerId: b.playerId,
          rank: idx + 1,
          score: b.score,
          isWinner,
          stats: {
            Status: b.solved ? `Solved (${b.guesses.length}/6)` : 'Unsolved',
            Secret: this.secretWord,
            Hints: b.hintsUsed,
          },
        };
      }),
    };
  }

  public dispose(): void {
    if (this.roundTimer) clearTimeout(this.roundTimer);
    if (this.botInterval) clearInterval(this.botInterval);
    this.roundTimer = null;
    this.botInterval = null;
  }
}
