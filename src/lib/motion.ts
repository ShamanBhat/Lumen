import type { Transition } from 'motion/react';

// Shared curves; keep in sync with --default-transition-timing-function in index.css.
export const EASE: [number, number, number, number] = [0.45, 0, 0.2, 1];
export const EASE_CSS = 'cubic-bezier(0.45, 0, 0.2, 1)';

export const MOTION = {
  snappy: { duration: 0.32, ease: EASE },
  sheet: { duration: 0.42, ease: EASE },
  gentle: { duration: 0.6, ease: EASE },
  pop: { duration: 0.45, ease: EASE },
} satisfies Record<string, Transition>;

// Physics only where a gesture hands over velocity (drag snap-back); a tween would hitch.
export const RELEASE = { type: 'spring', stiffness: 420, damping: 40 } satisfies Transition;

export const fade = (duration: number, delay = 0): Transition => ({ duration, delay, ease: EASE });

// Uses `translate` so it composes with motion's `transform` on the same element.
export function shake(el: Element | null) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate({ translate: ['0', '-7px', '6px', '-4px', '2px', '0'] }, { duration: 380, easing: EASE_CSS });
}
