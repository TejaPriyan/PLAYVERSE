import type { RoomPlayer, RoomSettings } from '@playverse/shared-types';

export interface GamePlayerOutcome {
  playerId: string;
  rank: number;
  score: number;
  isWinner: boolean;
  stats: Record<string, number | string>;
}

export interface GameMatchOutcome {
  isDraw: boolean;
  rankings: GamePlayerOutcome[];
}

export interface ServerGameContext {
  roomId: string;
  roomCode: string;
  gameId: string;
  players: RoomPlayer[];
  settings: RoomSettings;
  matchNumber: number;
  emitState: () => void;
  emitEvent: (event: string, data: unknown) => void;
  onFinish: () => void;
  recordTickDuration?: (durationMs: number) => void;
}

export interface ServerGameInstance {
  readonly gameId: string;
  start(): void;
  getStateForPlayer(playerId: string | null): unknown;
  handleAction(
    playerId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; error?: string };
  onPlayerDisconnect(playerId: string): void;
  onPlayerReconnect(playerId: string): void;
  isFinished(): boolean;
  getOutcome(): GameMatchOutcome | null;
  dispose(): void;
}
