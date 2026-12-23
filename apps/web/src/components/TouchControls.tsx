'use client';

import React, { useRef, useState } from 'react';

export function VirtualJoystick({
  label,
  onChange,
  size = 104,
}: {
  label: string;
  onChange: (dx: number, dy: number, active: boolean) => void;
  size?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxRadius = size * 0.36;

  const updateFromEvent = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / maxRadius, dy / maxRadius, true);
  };

  return (
    <div
      ref={containerRef}
      style={{ width: size, height: size, touchAction: 'none' }}
      onPointerDown={(e) => {
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0, false);
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0, false);
      }}
      className="relative rounded-full bg-cosmos-900/75 border-2 border-cyan-400/35 flex items-center justify-center select-none"
      aria-label={label}
    >
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pointer-events-none">
        {label}
      </span>
      <div
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
        }}
        className="absolute w-10 h-10 rounded-full bg-gradient-to-br from-cyan-400 to-violet-500 shadow-neon-cyan pointer-events-none"
      />
    </div>
  );
}
