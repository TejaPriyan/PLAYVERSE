'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, Bell, CheckCircle2, VolumeX, X, AlertTriangle } from 'lucide-react';
import { soundEngine, type SoundCue } from '@/lib/audio';
import { usePlayverseStore } from '@/lib/store';

export function ToastViewport() {
  const toasts = usePlayverseStore((s) => s.toasts);
  const dismissToast = usePlayverseStore((s) => s.dismissToast);
  const muted = usePlayverseStore((s) => s.audio.muted);
  const [visualCue, setVisualCue] = useState<SoundCue | null>(null);

  useEffect(() => {
    return soundEngine.onVisualCue((cue) => {
      if (usePlayverseStore.getState().audio.muted && cue !== 'click') {
        setVisualCue(cue);
        const t = window.setTimeout(() => setVisualCue(null), 900);
        return () => window.clearTimeout(t);
      }
    });
  }, []);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {muted && visualCue && (
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-cosmos-800/95 border border-cyan-400/40 text-xs text-cyan-200 shadow-lg">
          <VolumeX className="w-3.5 h-3.5 text-cyan-400" />
          <span>Audio Muted • Event: {visualCue}</span>
        </div>
      )}

      {toasts.map((t) => {
        const borderClass =
          t.kind === 'error'
            ? 'border-rose-500/50 bg-cosmos-900/95'
            : t.kind === 'achievement'
              ? 'border-amber-400/60 bg-cosmos-900/95'
              : t.kind === 'invite'
                ? 'border-cyan-400/60 bg-cosmos-900/95'
                : 'border-violet-400/50 bg-cosmos-900/95';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto w-full rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md flex items-start gap-3 ${borderClass}`}
          >
            <div className="mt-0.5 shrink-0">
              {t.kind === 'error' ? (
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              ) : t.kind === 'achievement' ? (
                <Award className="w-5 h-5 text-amber-400" />
              ) : t.kind === 'invite' ? (
                <Bell className="w-5 h-5 text-cyan-400" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-white">{t.title}</div>
              {t.message && <p className="text-xs text-slate-300 mt-0.5">{t.message}</p>}
              {t.actionLabel && t.actionHref && (
                <Link
                  href={t.actionHref}
                  onClick={() => dismissToast(t.id)}
                  className="inline-block mt-2 px-3 py-1 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-cosmos-950"
                >
                  {t.actionLabel}
                </Link>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
