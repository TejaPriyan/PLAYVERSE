'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import type { RoomPlayer } from '@playverse/shared-types';

const LoadingBox = () => (
  <div className="p-10 text-center text-sm text-cyan-300 font-semibold animate-pulse">
    Loading game engine module...
  </div>
);

const TicTacToeClient = dynamic(() => import('./TicTacToeClient'), {
  ssr: false,
  loading: LoadingBox,
});
const ConnectFourClient = dynamic(() => import('./ConnectFourClient'), {
  ssr: false,
  loading: LoadingBox,
});
const ChessClient = dynamic(() => import('./ChessClient'), {
  ssr: false,
  loading: LoadingBox,
});
const LudoClient = dynamic(() => import('./LudoClient'), {
  ssr: false,
  loading: LoadingBox,
});
const TapRaceClient = dynamic(() => import('./TapRaceClient'), {
  ssr: false,
  loading: LoadingBox,
});
const FastestFingerClient = dynamic(() => import('./FastestFingerClient'), {
  ssr: false,
  loading: LoadingBox,
});
const WordGuessingClient = dynamic(() => import('./WordGuessingClient'), {
  ssr: false,
  loading: LoadingBox,
});
const PixelShooterClient = dynamic(() => import('./PixelShooterClient'), {
  ssr: false,
  loading: LoadingBox,
});
const NeonKart3DClient = dynamic(() => import('./NeonKart3DClient'), {
  ssr: false,
  loading: LoadingBox,
});
const ChaosSurvivalClient = dynamic(() => import('./ChaosSurvivalClient'), {
  ssr: false,
  loading: LoadingBox,
});

export function GameStageLoader({
  gameId,
  gameState,
  myPlayerId,
  players,
}: {
  gameId: string;
  gameState: unknown;
  myPlayerId: string;
  players: RoomPlayer[];
}) {
  switch (gameId) {
    case 'tic-tac-toe':
      return <TicTacToeClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'connect-four':
      return <ConnectFourClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'chess':
      return <ChessClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'ludo':
      return <LudoClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'tap-race':
      return <TapRaceClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'fastest-finger':
      return <FastestFingerClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'word-guessing':
      return <WordGuessingClient state={gameState as never} myPlayerId={myPlayerId} players={players} />;
    case 'pixel-shooter':
      return <PixelShooterClient state={gameState as never} myPlayerId={myPlayerId} />;
    case 'neon-kart-3d':
      return <NeonKart3DClient state={gameState as never} myPlayerId={myPlayerId} />;
    case 'chaos-survival':
      return <ChaosSurvivalClient state={gameState as never} myPlayerId={myPlayerId} />;
    default:
      return <div className="p-8 text-center text-rose-300">Unknown game module: {gameId}</div>;
  }
}
