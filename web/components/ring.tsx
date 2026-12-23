"use client";

import { MotionConfig, motion } from "motion/react";

export function Ring({ score, color, label }: { score: number; color: string; label: string }) {
  const radius = 84;
  const length = 2 * Math.PI * radius;
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative size-52 shrink-0" role="img" aria-label={`Readiness ${Math.round(score)} out of 100: ${label}`}>
        <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
          <circle cx="100" cy="100" r={radius} fill="none" strokeWidth="12"
            stroke={`color-mix(in oklab, ${color} 18%, var(--color-card))`} />
          <motion.circle key={score} cx="100" cy="100" r={radius} fill="none" strokeWidth="12" strokeLinecap="round"
            stroke={color} strokeDasharray={length}
            initial={{ strokeDashoffset: length }} animate={{ strokeDashoffset: length * (1 - score / 100) }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center" aria-hidden>
          <div className="text-6xl font-semibold tracking-tight">{Math.round(score)}</div>
          <div className="mt-1 text-sm text-sub">{label}</div>
        </div>
      </div>
    </MotionConfig>
  );
}
