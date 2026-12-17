import { Archive, CheckCircle2, Clock, Columns3, CornerUpLeft, Inbox, MessageSquareReply, SkipForward } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react';
import { SPRING } from '@/lib/motion';
import { useEffect, useMemo, useRef } from 'react';
import { Kbd } from '@/components/ui';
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

const cardTransition = { ...SPRING.sheet, zIndex: { duration: 0 } };
const stackLayer = 'absolute rounded-2xl border border-[var(--glass-border)] bg-[var(--column)]';

export function Focus() {
  const board = useBoard();
  const selectedId = useUI((s) => s.selectedThreadId);
  const select = useUI((s) => s.select);
  const setVisibleIds = useUI((s) => s.setVisibleIds);
  const setLayout = useUI((s) => s.setLayout);
  const reduceMotion = useReducedMotion();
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

  const total = queue.length + handled;
  const progress = total ? handled / total : 1;

  const actions: { label: string; kbd: string; icon: typeof Archive; run: () => void; tone?: string }[] = [
    { label: 'Archive', kbd: 'E', icon: Archive, run: archive, tone: 'text-emerald-500' },
    { label: 'Reply', kbd: 'R', icon: CornerUpLeft, run: () => current && void openReply(current, 'reply') },
    { label: 'To reply', kbd: '2', icon: MessageSquareReply, run: () => toLane('reply'), tone: 'text-rose-500' },
    { label: 'Waiting', kbd: '3', icon: Clock, run: () => toLane('waiting'), tone: 'text-amber-500' },
    { label: 'Later', kbd: '4', icon: Inbox, run: () => toLane('later'), tone: 'text-violet-500' },
    { label: 'Skip', kbd: 'J', icon: SkipForward, run: skip },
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
              transition={SPRING.gentle}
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
            <CheckCircle2 className="h-14 w-14 text-accent" strokeWidth={1.4} />
            <h2 className="text-2xl font-bold tracking-tight">Inbox zero</h2>
            <p className="max-w-sm text-[14px] text-muted">Everything has been triaged. Take a breath, or check what's waiting on the board.</p>
            <button
              onClick={() => setLayout('board')}
              className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-elevated px-3 py-1.5 text-[13px] font-medium hover:bg-hover"
            >
              <Columns3 className="h-4 w-4" /> Open board
            </button>
          </motion.div>
        ) : (
          <div className="relative mx-auto h-full max-w-4xl">
            {queue.length > 2 && (
              <motion.div
                key={`back-${current.id}`}
                initial={reduceMotion ? false : { y: dir === 'prev' ? -6 : 6 }}
                animate={{ y: 0 }}
                transition={SPRING.sheet}
                className={cn(stackLayer, 'inset-x-10 bottom-0 top-6')}
              />
            )}
            {queue.length > 1 && (
              <motion.div
                key={`mid-${current.id}`}
                initial={reduceMotion ? false : { y: dir === 'prev' ? -4 : 4 }}
                animate={{ y: 0 }}
                transition={SPRING.sheet}
                className={cn(stackLayer, 'inset-x-5 bottom-0 top-3')}
              />
            )}
            <AnimatePresence initial={false} custom={dir} mode="popLayout">
              <motion.div
                key={current.id}
                custom={dir}
                variants={reduceMotion ? fadeVariants : deckVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={cardTransition}
                className="absolute inset-x-0 bottom-3 top-0 overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--sheet)] shadow-[0_30px_80px_-24px_rgba(30,10,80,0.45)] backdrop-blur-2xl"
              >
                <Reader threadId={current.id} />
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </div>

      <footer className="flex justify-center gap-2 px-8 pb-6 pt-3">
        {actions.map((a) => (
          <button
            key={a.label}
            onClick={a.run}
            disabled={!current}
            className="group flex min-w-[96px] flex-col items-center gap-1 rounded-xl border border-[var(--glass-border)] bg-elevated px-3 py-2 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md disabled:pointer-events-none disabled:opacity-40"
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
