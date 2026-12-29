"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Star } from "lucide-react";

export function DrawTick({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#16A34A" />
      <motion.path
        d="M7.5 12.5L10.5 15.5L16.5 9"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      />
    </svg>
  );
}

const CONFETTI_DOTS = [
  { dx: -44, dy: -36, color: "#16A34A" },
  { dx: -22, dy: -52, color: "#F59E0B" },
  { dx: 18, dy: -54, color: "#4F46E5" },
  { dx: 46, dy: -32, color: "#16A34A" },
  { dx: -38, dy: 14, color: "#F59E0B" },
  { dx: 40, dy: 18, color: "#2563EB" },
  { dx: 0, dy: -60, color: "#F59E0B" },
];

export function ConfettiBurst({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-30" aria-hidden="true">
      {CONFETTI_DOTS.map((dot, idx) => (
        <motion.span
          key={idx}
          initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
          animate={{ x: dot.dx, y: dot.dy, scale: 1, opacity: 0 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
          style={{ backgroundColor: dot.color }}
          className="absolute block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
        />
      ))}
    </div>
  );
}

export function WrongShake({
  shakeKey,
  children,
}: {
  shakeKey: number;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      key={shakeKey}
      initial={false}
      animate={shakeKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
      transition={{ duration: 0.36 }}
    >
      {children}
    </motion.div>
  );
}

export function CorrectPopCard({
  popping,
  children,
  className = "",
}: {
  popping: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      animate={popping ? { scale: [1, 1.025, 1] } : { scale: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`relative ${className}`}
    >
      <ConfettiBurst active={popping} />
      {children}
    </motion.div>
  );
}

export interface FlyParticle {
  id: number;
  amount: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function FlyingPointsLayer({ particles }: { particles: FlyParticle[] }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      <AnimatePresence>
        {particles.map((p) => (
          <motion.div
            key={p.id}
            initial={{ x: p.startX, y: p.startY, scale: 0.9, opacity: 1 }}
            animate={{ x: p.endX, y: p.endY, scale: 1.1, opacity: 0.15 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.72, ease: "easeInOut" }}
            className="fixed left-0 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F59E0B] px-3 py-1 text-sm font-bold text-white shadow-md"
          >
            +{p.amount}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function LessonStarsBanner({
  stars,
  details,
}: {
  stars: number;
  details: { learn: boolean; questions: boolean; timeline_map: boolean };
}) {
  const milestones = [
    { label: "Learn done", done: details.learn },
    { label: "All questions done", done: details.questions },
    { label: "Timeline & Map done", done: details.timeline_map },
  ];

  return (
    <div className="flex items-center gap-4 rounded-xl border border-[#E2E7F3] bg-white px-5 py-3.5">
      <div className="flex items-center gap-1.5" aria-label={`${stars} of 3 stars`}>
        {[0, 1, 2].map((i) => {
          const filled = i < stars;
          return (
            <motion.div
              key={`${i}-${filled ? "y" : "n"}`}
              initial={filled ? { scale: 0.4, opacity: 0 } : false}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: filled ? i * 0.2 : 0, duration: 0.3 }}
            >
              <Star
                className={
                  filled
                    ? "h-6 w-6 fill-[#F59E0B] text-[#F59E0B]"
                    : "h-6 w-6 text-[#CBD5E1]"
                }
              />
            </motion.div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {milestones.map((m) => (
          <span
            key={m.label}
            className={
              m.done
                ? "rounded-full bg-[#DCFCE7] px-2.5 py-1 font-semibold text-[#16A34A]"
                : "rounded-full bg-[#F1F5F9] px-2.5 py-1 font-medium text-[#5B6785]"
            }
          >
            {m.done ? "✓ " : ""}
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}
