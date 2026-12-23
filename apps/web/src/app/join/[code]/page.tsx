'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { isValidRoomCode, normalizeRoomCode } from '@playverse/game-protocol';
import { apiFetch } from '@/lib/api';

export default function JoinInvitePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const normalized = normalizeRoomCode(params?.code || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isValidRoomCode(normalized)) {
      setError('Invalid 6-character room code in invitation link.');
      return;
    }

    apiFetch(`/api/rooms/${normalized}`)
      .then(() => {
        router.replace(`/room/${normalized}`);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Room not found or has expired.');
      });
  }, [normalized, router]);

  return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
      {!error ? (
        <>
          <div className="text-xl font-black text-white">Joining Room {normalized}...</div>
          <p className="text-sm text-slate-400">
            Validating invitation and connecting to PLAYVERSE multiplayer lobby...
          </p>
        </>
      ) : (
        <div
          role="alert"
          className="rounded-3xl bg-cosmos-900 border border-rose-500/40 p-6 space-y-4"
        >
          <div className="text-lg font-bold text-rose-300">Unable to Join Room</div>
          <p className="text-sm text-slate-300">{error}</p>
          <div className="flex justify-center gap-3">
            <Link
              href="/games"
              className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold"
            >
              Browse Game Library
            </Link>
            <Link
              href="/"
              className="px-4 py-2 rounded-xl bg-cosmos-800 text-slate-200 text-xs font-bold border border-white/10"
            >
              Go Home
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
