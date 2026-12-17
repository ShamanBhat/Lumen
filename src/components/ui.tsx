import { LoaderCircle, Star } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { MOTION } from '@/lib/motion';
import type { Address } from '@/lib/types';
import { cn, colorFor, initials } from '@/lib/utils';

export const modKey = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl+';

export function IconButton({
  label,
  shortcut,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label}  ${shortcut}` : label}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-hover hover:text-fg active:scale-95 disabled:pointer-events-none disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Button({
  variant = 'secondary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5',
        variant === 'primary' && 'bg-accent text-accent-fg shadow-sm hover:brightness-110',
        variant === 'secondary' && 'border border-border bg-elevated text-fg shadow-sm hover:bg-hover',
        variant === 'ghost' && 'text-muted hover:bg-hover hover:text-fg',
        variant === 'danger' && 'bg-danger text-white hover:brightness-110',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

const STARRED = 'fill-amber-400 text-amber-400';

const BURST_TONES = {
  amber: { ring: 'border-amber-400', big: 'bg-amber-400', small: 'bg-amber-300' },
  accent: { ring: 'border-accent', big: 'bg-accent', small: 'bg-accent/60' },
};

const BURST_SIZES = {
  sm: { big: '-ml-[3px] -mt-[3px] h-1.5 w-1.5', small: '-ml-[2px] -mt-[2px] h-1 w-1' },
  lg: { big: '-ml-[5px] -mt-[5px] h-2.5 w-2.5', small: '-ml-[3px] -mt-[3px] h-1.5 w-1.5' },
};

// Fills its nearest positioned ancestor; give that ancestor `relative`.
export function Burst({
  radius,
  tone = 'amber',
  size = 'sm',
}: {
  radius: number;
  tone?: keyof typeof BURST_TONES;
  size?: keyof typeof BURST_SIZES;
}) {
  const colors = BURST_TONES[tone];
  const dots = BURST_SIZES[size];
  return (
    <>
      <motion.span
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 rounded-full border-2', colors.ring)}
        initial={{ scale: 0.4, opacity: 0.9 }}
        animate={{ scale: 1.9, opacity: 0 }}
        transition={MOTION.pop}
      />
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i * Math.PI) / 4 - Math.PI / 2;
        // Alternate long and short sparks; start past the icon's edge so they're never hidden under it.
        const r = i % 2 ? radius * 0.75 : radius;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        return (
          <motion.span
            key={i}
            aria-hidden
            className={cn(
              'pointer-events-none absolute left-1/2 top-1/2 rounded-full',
              i % 2 ? cn(dots.small, colors.small) : cn(dots.big, colors.big),
            )}
            initial={{ x: x * r * 0.4, y: y * r * 0.4, scale: 0.4, opacity: 0 }}
            animate={{
              x: [x * r * 0.4, x * r * 0.85, x * r],
              y: [y * r * 0.4, y * r * 0.85, y * r],
              scale: [0.4, 1.2, 0],
              opacity: [0, 1, 0],
            }}
            transition={{ ...MOTION.gentle, times: [0, 0.35, 1] }}
          />
        );
      })}
    </>
  );
}

// Animates only when `starred` changes while mounted; key it by thread so switching threads doesn't count.
export function StarIcon({ starred }: { starred: boolean }) {
  const reduceMotion = useReducedMotion();
  const prev = useRef(starred);
  const [play, setPlay] = useState(0);
  useEffect(() => {
    if (prev.current === starred) return;
    prev.current = starred;
    setPlay((p) => p + 1);
  }, [starred]);

  const icon = <Star className={cn(starred && STARRED)} />;
  if (reduceMotion) return icon;
  return (
    <span className="relative inline-flex">
      <motion.span
        key={play}
        className="inline-flex"
        animate={play ? { scale: starred ? [1, 0.6, 1.25, 1] : [1, 0.8, 1] } : undefined}
        transition={starred ? MOTION.pop : MOTION.snappy}
      >
        {icon}
      </motion.span>
      {play > 0 && starred && <Burst key={`burst-${play}`} radius={16} />}
    </span>
  );
}

// Pops in with a burst when a thread becomes starred; already-starred rows mount silently.
export function StarBadge({ starred }: { starred: boolean }) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return starred ? <Star className={cn('h-3 w-3', STARRED)} /> : null;
  return (
    <AnimatePresence initial={false}>
      {starred && (
        <motion.span
          key="star"
          className="relative inline-flex"
          initial={{ scale: 0 }}
          animate={{ scale: [0, 1.3, 1] }}
          exit={{ scale: 0, opacity: 0 }}
          transition={MOTION.pop}
        >
          <Star className={cn('h-3 w-3', STARRED)} />
          <Burst radius={10} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-border bg-surface px-1 font-sans text-[11px] leading-[18px] text-subtle">
      {children}
    </kbd>
  );
}

export function Avatar({ address, size = 32 }: { address: Address; size?: number }) {
  return (
    <div
      style={{ width: size, height: size, background: colorFor(address.email), fontSize: size * 0.38 }}
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white"
    >
      {initials(address)}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('h-4 w-4 animate-spin', className)} />;
}

export function Logo({ className, open = false }: { className?: string; open?: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn('h-6 w-6 text-accent', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <motion.rect
        x="11"
        y="8.5"
        width="10"
        height="6"
        rx="1"
        strokeWidth="1.8"
        initial={false}
        animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      />
      {/* Same commands in both states so the flap morphs instead of swapping. */}
      <motion.path
        initial={false}
        animate={{ d: open ? 'M5 11 L16 3 L27 11 L27 25 L5 25 Z' : 'M5 11 L16 11 L27 11 L27 25 L5 25 Z' }}
      />
      <path d="M5 11 L16 19 L27 11" />
    </svg>
  );
}

const WORDMARK =
  'M2 27 C5 25 9 18 10.5 11 C11.5 6 10 3.5 8.5 4 C7 4.5 6.5 8 6.5 13 C6.5 20 7 27.5 10.5 27.5 C13.5 27.5 15 22 15.5 16 C15.5 22 16 28 19.5 28 C23 28 24.5 22 25 16 C25 22 25 27.5 27.5 27.5 C29.5 27.5 30.5 21 31.5 16 L31.5 28 C32 21 34 16 37 16 C40 16 40 21 40 28 C40.5 21 42.5 16 45.5 16 C48.5 16 48.5 21 48.5 25 C48.5 27 49.5 28 51 28 C54 28 59 24 59 19.5 C59 17 57.5 16 56 16 C53.5 16 52.5 19 52.5 22 C52.5 25.5 54.5 28 57.5 28 C60 28 61.5 26.5 62.5 24.5 C63.5 21 63.8 18 64 16 L64 28 C64.5 21 66.5 16 69.5 16 C72.5 16 72.5 21 72.5 25 C72.5 27 73.5 28 75 28 C77 28 78.5 26 79.5 24';

export function Wordmark({ className }: { className?: string }) {
  const [replays, setReplays] = useState(0);
  const drawing = useRef(true);
  return (
    <svg
      // Box is centered on the x-height, not the ascender, so it lines up with icons; the "l" overflows the top.
      viewBox="0 5.5 82 29"
      className={cn('h-6 w-auto overflow-visible text-fg', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Lumen"
      onMouseEnter={() => {
        if (drawing.current) return;
        drawing.current = true;
        setReplays((n) => n + 1);
      }}
    >
      <path
        key={replays}
        d={WORDMARK}
        pathLength={1}
        className="wordmark-draw"
        style={replays ? { animationDelay: '0s' } : undefined}
        onAnimationEnd={() => (drawing.current = false)}
      />
    </svg>
  );
}
