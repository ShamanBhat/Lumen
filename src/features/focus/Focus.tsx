import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  CornerUpLeft,
  Inbox,
  MessageSquareReply,
  SkipForward,
} from 'lucide-react';
import {
  animate,
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
  type Variants,
} from 'motion/react';
import { MOTION, RELEASE } from '@/lib/motion';
import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { Burst, Kbd } from '@/components/ui';
import { useBoard } from '@/features/board/useBoard';
import { openReply } from '@/features/composer/replies';
import { Reader } from '@/features/reader/Reader';
import type { Thread } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useUI } from '@/store/ui';
import { runThreadAction } from '@/sync/actions';
import { moveToLane, type Lane } from '@/sync/lanes';

type Dir = 'next' | 'prev' | 'archive' | 'lane';

const TOSSED = { x: -240, y: -8, rotate: -6, scale: 1, opacity: 0, zIndex: 2 };
const IN_STACK = { x: 0, y: 24, rotate: 0, scale: 0.94, opacity: 0, zIndex: 0 };

const deckVariants: Variants = {
  enter: (dir: Dir) => (dir === 'prev' ? TOSSED : IN_STACK),
  center: { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, zIndex: 1 },
  exit: (dir: Dir) =>
    dir === 'next'
      ? TOSSED
      : dir === 'prev'
        ? IN_STACK
        : dir === 'archive'
          ? { x: -280, y: 60, rotate: -12, scale: 0.96, opacity: 0, zIndex: 2 }
          : { x: 0, y: -140, rotate: 0, scale: 0.92, opacity: 0, zIndex: 2 },
};

const fadeVariants: Variants = { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } };

const cardTransition = { ...MOTION.sheet, zIndex: { duration: 0 } };
const stackLayer = 'absolute rounded-2xl border border-[var(--glass-border)] bg-[var(--column)]';
const navButton =
  'grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--glass-border)] bg-elevated text-muted shadow-xs backdrop-blur transition-all hover:text-fg hover:shadow-md active:scale-95 disabled:pointer-events-none disabled:opacity-30';

const SWIPE_PX = 100;
const SWIPE_VELOCITY = 600;
const WHEEL_PX = 80;

function DeckCard({
  id,
  dir,
  reduceMotion,
  onSwipe,
}: {
  id: string;
  dir: Dir;
  reduceMotion: boolean;
  onSwipe: (delta: 1 | -1) => boolean;
}) {
  const controls = useDragControls();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 0, 300], reduceMotion ? [0, 0, 0] : [-6, 0, 6]);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, [contenteditable]')) return;
    // Mouse drags inside message text select text instead of swiping.
    if (e.pointerType === 'mouse' && target.closest('article')) return;
    controls.start(e);
  };

  const onDragEnd = (_: unknown, { offset, velocity }: PanInfo) => {
    const delta = offset.x < -SWIPE_PX || velocity.x < -SWIPE_VELOCITY ? 1 : offset.x > SWIPE_PX || velocity.x > SWIPE_VELOCITY ? -1 : 0;
    if (!delta || !onSwipe(delta)) animate(x, 0, RELEASE);
  };

  return (
    <motion.div
      custom={dir}
      variants={reduceMotion ? fadeVariants : deckVariants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={cardTransition}
      className="absolute inset-x-0 bottom-3 top-0"
    >
      <motion.div
        drag="x"
        dragControls={controls}
        dragListener={false}
        dragMomentum={false}
        onPointerDown={onPointerDown}
        onDragEnd={onDragEnd}
        style={{ x, rotate, touchAction: 'pan-y' }}
        className="h-full overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--sheet)] shadow-[0_30px_80px_-24px_rgba(30,10,80,0.45)] backdrop-blur-2xl"
      >
        <Reader threadId={id} />
      </motion.div>
    </motion.div>
  );
}

export function Focus() {
  const board = useBoard();
  const selectedId = useUI((s) => s.selectedThreadId);
  const select = useUI((s) => s.select);
  const setVisibleIds = useUI((s) => s.setVisibleIds);
  const setLayout = useUI((s) => s.setLayout);
  const reduceMotion = useReducedMotion() ?? false;
  // Unread state at first sight keeps the order stable after opening marks a thread read.
  const wasUnread = useRef(new Map<string, boolean>());
  const lastIndex = useRef(0);
  const pendingDir = useRef<Dir | null>(null);
  const shown = useRef<{ id?: string; index: number; dir: Dir }>({ index: 0, dir: 'next' });

  const queue = useMemo(() => {
    const inbox = board?.inbox ?? [];
    for (const t of inbox) if (!wasUnread.current.has(t.id)) wasUnread.current.set(t.id, t.unread);
    return [...inbox].sort(
      (a, b) => Number(wasUnread.current.get(b.id)) - Number(wasUnread.current.get(a.id)) || b.date - a.date,
    );
  }, [board]);

  const index = queue.findIndex((t) => t.id === selectedId);
  // Until the effect below re-selects, keep showing the card that will be picked so the exit isn't lost.
  const current: Thread | undefined = queue[index] ?? queue[Math.min(lastIndex.current, queue.length - 1)];
  const handled = wasUnread.current.size - queue.length;

  // J/K arrive via global shortcuts, so infer the direction from how the position changed.
  if (current && current.id !== shown.current.id) {
    const at = index >= 0 ? index : lastIndex.current;
    shown.current = {
      id: current.id,
      index: at,
      dir: pendingDir.current ?? (shown.current.id && at < shown.current.index ? 'prev' : 'next'),
    };
    pendingDir.current = null;
  }
  if (!current) pendingDir.current = null;
  const dir = shown.current.dir;

  // Celebrate only when the queue empties while watching, not when opening an empty Focus.
  const wasFull = useRef(false);
  const celebrate = useRef(false);
  if (queue.length) {
    wasFull.current = true;
    celebrate.current = false;
  } else if (wasFull.current) {
    wasFull.current = false;
    celebrate.current = true;
  }

  useEffect(() => setVisibleIds(queue.map((t) => t.id)), [queue]);

  useEffect(() => {
    if (index >= 0) {
      lastIndex.current = index;
      return;
    }
    if (queue.length) select(queue[Math.min(lastIndex.current, queue.length - 1)].id);
  }, [queue, index]);

  const archive = () => {
    if (!current) return;
    pendingDir.current = 'archive';
    void runThreadAction(current, 'archive');
  };
  const toLane = (lane: Lane) => {
    if (!current) return;
    pendingDir.current = 'lane';
    void moveToLane(current, lane);
  };
  const skip = () => {
    if (queue.length < 2) return;
    pendingDir.current = 'next';
    select(queue[(index + 1) % queue.length].id);
  };
  const step = (delta: 1 | -1) => {
    const target = index >= 0 ? queue[index + delta] : undefined;
    if (!target) return false;
    pendingDir.current = delta > 0 ? 'next' : 'prev';
    select(target.id);
    return true;
  };
  const stepRef = useRef(step);
  stepRef.current = step;

  const deckRef = useRef<HTMLDivElement>(null);
  const hasCurrent = !!current;
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return;
    let acc = 0;
    let locked = false;
    let idle = 0;
    // One card per trackpad gesture; the gesture ends after a short pause in wheel events.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        acc = 0;
        locked = false;
      }, 200);
      if (locked) return;
      acc += e.deltaX;
      if (Math.abs(acc) >= WHEEL_PX) {
        locked = true;
        stepRef.current(acc > 0 ? 1 : -1);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      clearTimeout(idle);
    };
  }, [hasCurrent]);

  const total = queue.length + handled;
  const progress = total ? handled / total : 1;

  const actions: { label: string; kbd: string; icon: typeof Archive; run: () => void; tone?: string }[] = [
    { label: 'Archive', kbd: 'E', icon: Archive, run: archive, tone: 'text-emerald-500' },
    { label: 'Reply', kbd: 'R', icon: CornerUpLeft, run: () => current && void openReply(current, 'reply') },
    { label: 'To reply', kbd: '2', icon: MessageSquareReply, run: () => toLane('reply'), tone: 'text-rose-500' },
    { label: 'Waiting', kbd: '3', icon: Clock, run: () => toLane('waiting'), tone: 'text-amber-500' },
    { label: 'Later', kbd: '4', icon: Inbox, run: () => toLane('later'), tone: 'text-violet-500' },
    { label: 'Skip', kbd: 'K', icon: SkipForward, run: skip },
  ];

  return (
    <section className="flex h-full flex-col">
      <header className="flex items-center gap-4 px-8 pb-3 pt-5">
        <div>
          <div className="text-[12px] font-medium text-subtle">Focus</div>
          <h1 className="text-[22px] font-bold tracking-tight">
            {queue.length ? `${queue.length} left to triage` : 'All clear'}
          </h1>
        </div>
        <div className="ml-auto flex w-64 items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
            <motion.div
              className="h-full rounded-full bg-accent"
              animate={{ width: `${Math.round(progress * 100)}%` }}
              transition={MOTION.gentle}
            />
          </div>
          <span className="text-[12px] tabular-nums text-subtle">
            {handled}/{total}
          </span>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 px-8">
        {!current ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex h-full flex-col items-center justify-center gap-3 text-center"
          >
            <motion.span
              className="relative inline-flex"
              animate={celebrate.current ? { scale: [0.6, 1.15, 1] } : undefined}
              transition={MOTION.pop}
            >
              <CheckCircle2 className="h-14 w-14 text-accent" strokeWidth={1.4} />
              {celebrate.current && <Burst radius={56} tone="accent" size="lg" />}
            </motion.span>
            <h2 className="text-2xl font-bold tracking-tight">Inbox zero</h2>
            <p className="max-w-sm text-[14px] text-muted">Everything has been triaged. Take a breath, or check what's waiting on the board.</p>
            <button
              onClick={() => setLayout('board')}
              className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-elevated px-3 py-1.5 text-[13px] font-medium transition hover:bg-hover active:scale-[0.98]"
            >
              <Columns3 className="h-4 w-4" /> Open board
            </button>
          </motion.div>
        ) : (
          <div className="mx-auto flex h-full max-w-[62.5rem] items-center gap-4">
            <button className={navButton} onClick={() => step(-1)} disabled={index <= 0} title="Previous (J / ←)" aria-label="Previous">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div ref={deckRef} className="relative h-full flex-1">
              {queue.length > 2 && (
                <motion.div
                  key={`back-${current.id}`}
                  initial={reduceMotion ? false : { y: dir === 'prev' ? -6 : 6 }}
                  animate={{ y: 0 }}
                  transition={MOTION.sheet}
                  className={cn(stackLayer, 'inset-x-10 bottom-0 top-6')}
                />
              )}
              {queue.length > 1 && (
                <motion.div
                  key={`mid-${current.id}`}
                  initial={reduceMotion ? false : { y: dir === 'prev' ? -4 : 4 }}
                  animate={{ y: 0 }}
                  transition={MOTION.sheet}
                  className={cn(stackLayer, 'inset-x-5 bottom-0 top-3')}
                />
              )}
              <AnimatePresence initial={false} custom={dir}>
                <DeckCard key={current.id} id={current.id} dir={dir} reduceMotion={reduceMotion} onSwipe={step} />
              </AnimatePresence>
            </div>
            <button
              className={navButton}
              onClick={() => step(1)}
              disabled={index < 0 || index >= queue.length - 1}
              title="Next (K / →)"
              aria-label="Next"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      <footer className="flex justify-center gap-2 px-8 pb-6 pt-3">
        {actions.map((a) => (
          <button
            key={a.label}
            onClick={a.run}
            disabled={!current}
            className="group flex min-w-[96px] flex-col items-center gap-1 rounded-xl border border-[var(--glass-border)] bg-elevated px-3 py-2 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
          >
            <a.icon className={cn('h-5 w-5', a.tone ?? 'text-muted')} />
            <span className="text-[12px] font-medium">{a.label}</span>
            <Kbd>{a.kbd}</Kbd>
          </button>
        ))}
      </footer>
    </section>
  );
}
