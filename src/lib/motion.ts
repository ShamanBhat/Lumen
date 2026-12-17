import type { Transition } from 'motion/react';

// Shared curves; keep in sync with --default-transition-timing-function in index.css.
export const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
export const EASE_CSS = 'cubic-bezier(0.32, 0.72, 0, 1)';

export const SPRING = {
  snappy: { type: 'spring', stiffness: 520, damping: 44, mass: 1 },
  sheet: { type: 'spring', stiffness: 380, damping: 40, mass: 1 },
  gentle: { type: 'spring', stiffness: 180, damping: 30, mass: 1 },
  pop: { type: 'spring', stiffness: 500, damping: 20, mass: 1 },
} satisfies Record<string, Transition>;

export const fade = (duration: number, delay = 0): Transition => ({ duration, delay, ease: EASE });
