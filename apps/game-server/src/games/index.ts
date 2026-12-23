import type { ServerGameContext, ServerGameInstance } from './engine-interface.js';
import { TicTacToeEngine } from './tic-tac-toe.js';
import { ConnectFourEngine } from './connect-four.js';
import { ChessEngine } from './chess.js';
import { LudoEngine } from './ludo.js';
import { TapRaceEngine } from './tap-race.js';
import { FastestFingerEngine } from './fastest-finger.js';
import { WordGuessingEngine } from './word-guessing.js';
import { PixelShooterEngine } from './pixel-shooter.js';
import { NeonKart3DEngine } from './neon-kart-3d.js';
import { ChaosSurvivalEngine } from './chaos-survival.js';

export * from './engine-interface.js';
export {
  TicTacToeEngine,
  ConnectFourEngine,
  ChessEngine,
  LudoEngine,
  TapRaceEngine,
  FastestFingerEngine,
  WordGuessingEngine,
  PixelShooterEngine,
  NeonKart3DEngine,
  ChaosSurvivalEngine,
};

export function createServerGameEngine(ctx: ServerGameContext): ServerGameInstance {
  switch (ctx.gameId) {
    case 'tic-tac-toe':
      return new TicTacToeEngine(ctx);
    case 'connect-four':
      return new ConnectFourEngine(ctx);
    case 'chess':
      return new ChessEngine(ctx);
    case 'ludo':
      return new LudoEngine(ctx);
    case 'tap-race':
      return new TapRaceEngine(ctx);
    case 'fastest-finger':
      return new FastestFingerEngine(ctx);
    case 'word-guessing':
      return new WordGuessingEngine(ctx);
    case 'pixel-shooter':
      return new PixelShooterEngine(ctx);
    case 'neon-kart-3d':
      return new NeonKart3DEngine(ctx);
    case 'chaos-survival':
      return new ChaosSurvivalEngine(ctx);
    default:
      throw new Error(`Unsupported playable game engine: ${ctx.gameId}`);
  }
}
