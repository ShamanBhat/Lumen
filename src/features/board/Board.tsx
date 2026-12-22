import {
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { Columns3, PanelRight, Paperclip, Rows3, Search, Sparkles, SquarePen, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { Avatar, Burst, Button, StarBadge } from '@/components/ui';
import type { Lane } from '@/db';
import { useAccounts, useViewSynced } from '@/hooks/data';
import { EASE_CSS, fade, MOTION } from '@/lib/motion';
import type { Account, Thread } from '@/lib/types';
import { cn, displayName, formatListDate } from '@/lib/utils';
import { useAiReady, useUI, type Density, type View } from '@/store/ui';
import { AI_NAMES } from '@/ai';
import { autoSort, LANES, moveToLane } from '@/sync/lanes';
import { useBoard, type BoardData } from './useBoard';

const FLASH_MS = 1700;
const INBOX_VIEW: View = { kind: 'inbox' };
const DROP_MS = 300;
const DROP_EASE = EASE_CSS;

const hideActiveCard = defaultDropAnimationSideEffects({ styles: { active: { opacity: '0' } } });

const dropAnimation: DropAnimation = {
  duration: DROP_MS,
  easing: DROP_EASE,
  sideEffects: (params) => {
    // Straighten the tilted overlay while it lands instead of snapping flat when it unmounts.
    const tilt = params.dragOverlay.node.firstElementChild as HTMLElement | null;
    if (tilt) {
      tilt.style.transition = `rotate ${DROP_MS}ms ${DROP_EASE}, box-shadow ${DROP_MS}ms ${DROP_EASE}`;
      tilt.style.rotate = '0deg';
      tilt.style.boxShadow = 'none';
    }
    return hideActiveCard(params);
  },
};

function primarySender(t: Thread, me?: string) {
  return [...t.participants].reverse().find((p) => p.email.toLowerCase() !== me) ?? t.participants[0] ?? { email: '?' };
}

function CardBody({
  thread,
  account,
  showAccount,
  density,
}: {
  thread: Thread;
  account?: Account;
  showAccount: boolean;
  density: Density;
}) {
  const sender = primarySender(thread, account?.email.toLowerCase());
  return (
    <>
      <div className="flex items-center gap-2">
        <Avatar address={sender} size={22} />
        <span className={cn('truncate text-[12.5px]', thread.unread ? 'font-semibold text-fg' : 'font-medium text-muted')}>
          {displayName(sender)}
        </span>
        <span className="ml-auto shrink-0 text-[11px] tabular-nums text-subtle">{formatListDate(thread.date)}</span>
      </div>
      <div
        className={cn(
          'mt-2 text-[13.5px] leading-snug',
          density === 'compact' ? 'line-clamp-1' : 'line-clamp-2',
          thread.unread ? 'font-semibold' : 'font-medium text-fg/90',
        )}
      >
        {thread.subject}
      </div>
      {density !== 'compact' && (
        <div
          className={cn('mt-1 text-[12.5px] leading-relaxed text-muted', density === 'roomy' ? 'line-clamp-3' : 'line-clamp-2')}
        >
          {thread.snippet}
        </div>
      )}
      <div className={cn('flex items-center gap-2 text-[11px] text-subtle', density === 'compact' ? 'mt-1.5' : 'mt-2.5')}>
        {thread.unread && <span className="rounded-full bg-accent/12 px-1.5 py-px font-semibold text-accent">New</span>}
        {showAccount && account && (
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: account.color }} title={account.email} />
        )}
        {thread.messageCount > 1 && <span>{thread.messageCount} messages</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {thread.hasAttachments && <Paperclip className="h-3 w-3" />}
          <StarBadge starred={thread.starred} />
        </span>
      </div>
    </>
  );
}

const CARD_PAD: Record<Density, string> = { compact: 'p-2.5', comfortable: 'p-3', roomy: 'p-4' };

function SkeletonCards() {
  return (
    <div aria-hidden className="space-y-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2.5 rounded-xl border border-border bg-elevated p-3" style={{ opacity: 1 - i * 0.25 }}>
          <div className="flex items-center gap-2">
            <div className="skeleton h-[22px] w-[22px] rounded-full" />
            <div className="skeleton h-3 w-24 rounded-full" />
            <div className="skeleton ml-auto h-2.5 w-8 rounded-full" />
          </div>
          <div className="skeleton h-3 w-4/5 rounded-full" />
          <div className="skeleton h-2.5 w-3/5 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function Card({
  thread,
  account,
  showAccount,
  density,
  selected,
  faded,
  flashAt,
  color,
  dropped,
  onOpen,
}: {
  thread: Thread;
  account?: Account;
  showAccount: boolean;
  density: Density;
  selected: boolean;
  faded: boolean;
  flashAt?: number;
  color: string;
  dropped: boolean;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: thread.id, data: { thread } });
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      // The drag overlay already flew the dropped card into place; a second layout animation would move it again.
      layout={dropped ? false : 'position'}
      layoutId={dropped ? undefined : thread.id}
      transition={MOTION.snappy}
      ref={setNodeRef}
      data-thread-id={thread.id}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      className={cn(
        'group relative cursor-grab select-none rounded-xl border bg-elevated shadow-xs outline-none transition-[box-shadow,transform] active:cursor-grabbing',
        CARD_PAD[density],
        'hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-accent/50',
        selected ? 'border-accent/60 ring-2 ring-accent/25' : 'border-border',
        isDragging && 'opacity-30',
        faded && !selected && 'opacity-60 hover:opacity-100',
      )}
    >
      <CardBody thread={thread} account={account} showAccount={showAccount} density={density} />
      {flashAt && (
        <motion.span
          key={flashAt}
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-xl"
          style={{
            boxShadow: `0 0 0 2px ${color}, 0 8px 20px -10px ${color}`,
            backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
          }}
          initial={{ opacity: 1, scale: reduceMotion ? 1 : 0.98 }}
          animate={{ opacity: 0, scale: reduceMotion ? 1 : 1.01 }}
          transition={fade(1.3, dropped ? DROP_MS / 1000 : 0.15)}
        />
      )}
    </motion.div>
  );
}

function Column({
  lane,
  threads,
  pulseAt,
  loading,
  children,
}: {
  lane: (typeof LANES)[number];
  threads: Thread[];
  pulseAt?: number;
  loading: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: lane.id });
  const reduceMotion = useReducedMotion();
  const unread = threads.filter((t) => t.unread).length;
  // Celebrate only when the inbox empties while watching.
  const wasFull = useRef(false);
  const celebrate = useRef(false);
  if (threads.length) {
    wasFull.current = true;
    celebrate.current = false;
  } else if (wasFull.current) {
    wasFull.current = false;
    celebrate.current = lane.id === 'inbox';
  }
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex h-full w-[300px] shrink-0 flex-col rounded-2xl transition-colors',
        isOver ? 'bg-accent/10 ring-2 ring-accent/40' : 'bg-[var(--column)] ring-1 ring-[var(--glass-border)]',
      )}
    >
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: lane.color }} />
        <span className="text-[13.5px] font-semibold">{lane.title}</span>
        <motion.span
          key={pulseAt ?? 0}
          initial={pulseAt && !reduceMotion ? { scale: 1.35 } : false}
          animate={{ scale: 1 }}
          transition={MOTION.pop}
          className="relative overflow-hidden rounded-full bg-bg px-1.5 text-[11px] font-medium tabular-nums text-subtle"
        >
          {pulseAt && (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-full"
              style={{ backgroundColor: lane.color }}
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={fade(1.1)}
            />
          )}
          <span className="relative">{threads.length}</span>
        </motion.span>
        {unread > 0 && <span className="text-[11px] text-accent">{unread} new</span>}
      </div>
      <div className="px-3.5 text-[11.5px] text-subtle">{lane.hint}</div>
      {/* Top padding lives inside the scroller so the first card's flash glow isn't clipped. */}
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-3 pt-2">
        {children}
        {loading && lane.id === 'inbox' && <SkeletonCards />}
        {threads.length === 0 && !loading && (
          <div
            className={cn(
              'grid h-24 place-items-center rounded-xl border border-dashed text-[12px] text-subtle',
              isOver ? 'border-accent/50 text-accent' : 'border-border',
            )}
          >
            {lane.id === 'inbox' ? (
              <motion.span
                className="relative px-3 py-1"
                animate={celebrate.current ? { scale: [0.6, 1.15, 1] } : undefined}
                transition={MOTION.pop}
              >
                Inbox zero 🎉
                {celebrate.current && <Burst radius={30} tone="accent" />}
              </motion.span>
            ) : (
              'Drop conversations here'
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function Board() {
  const liveBoard = useBoard();
  const [pending, setPending] = useState<ReadonlyMap<string, Lane>>(new Map());
  const [justDropped, setJustDropped] = useState<string | null>(null);

  // Optimistic lanes so the drop animation can target the card's final slot before the live query catches up.
  const board = useMemo(() => {
    if (!liveBoard || !pending.size) return liveBoard;
    const next = Object.fromEntries(LANES.map((l) => [l.id, liveBoard[l.id].filter((t) => !pending.has(t.id))])) as BoardData;
    for (const [id, lane] of pending) {
      const thread = LANES.flatMap((l) => liveBoard[l.id]).find((t) => t.id === id);
      if (thread) next[lane] = [...next[lane], thread].sort((a, b) => b.date - a.date);
    }
    return next;
  }, [liveBoard, pending]);

  useEffect(() => {
    if (!liveBoard || !pending.size) return;
    const settled = [...pending].filter(([id, lane]) => liveBoard[lane].some((t) => t.id === id));
    if (settled.length) {
      setPending((p) => {
        const next = new Map(p);
        settled.forEach(([id]) => next.delete(id));
        return next;
      });
    }
  }, [liveBoard]);
  const accounts = useAccounts() ?? [];
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ui = useUI(
    useShallow((s) => ({
      selectedThreadId: s.selectedThreadId,
      select: s.select,
      setVisibleIds: s.setVisibleIds,
      query: s.query,
      setQuery: s.setQuery,
      openComposer: s.openComposer,
      setLayout: s.setLayout,
      aiProvider: s.aiProvider,
      density: s.density,
      boardSplit: s.boardSplit,
      setBoardSplit: s.setBoardSplit,
    })),
  );
  const synced = useViewSynced(INBOX_VIEW);
  const aiReady = useAiReady();
  const [dragging, setDragging] = useState<Thread | null>(null);
  const [sorting, setSorting] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const lastLane = useRef(new Map<string, Lane>());
  const flashAt = useRef(new Map<string, number>());

  // Compare against the lane each card was last rendered in, so every move source (drag, keys, auto-sort, undo, sync) flashes.
  useMemo(() => {
    if (!board) return;
    const now = Date.now();
    for (const lane of LANES) {
      for (const t of board[lane.id]) {
        const prev = lastLane.current.get(t.id);
        if (prev && prev !== lane.id) flashAt.current.set(t.id, now);
        lastLane.current.set(t.id, lane.id);
      }
    }
  }, [board]);

  const recentFlash = (id: string) => {
    const at = flashAt.current.get(id);
    return at && Date.now() - at < FLASH_MS ? at : undefined;
  };

  useEffect(() => {
    ui.setVisibleIds(LANES.flatMap((l) => board?.[l.id].map((t) => t.id) ?? []));
  }, [board]);

  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.thread as Thread) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const thread = e.active.data.current?.thread as Thread | undefined;
    const lane = e.over?.id as Lane | undefined;
    if (!thread || !lane) return;
    const from = LANES.find((l) => board?.[l.id].some((t) => t.id === thread.id))?.id;
    if (from && from !== lane) {
      setPending((p) => new Map(p).set(thread.id, lane));
      setJustDropped(thread.id);
      setTimeout(() => setJustDropped((id) => (id === thread.id ? null : id)), DROP_MS + 200);
      setTimeout(() => {
        setPending((p) => {
          if (!p.has(thread.id)) return p;
          const next = new Map(p);
          next.delete(thread.id);
          return next;
        });
      }, 2000);
    }
    void moveToLane(thread, lane);
  };

  const runAutoSort = async () => {
    setSorting(true);
    try {
      await autoSort(board?.inbox ?? []);
    } finally {
      setSorting(false);
    }
  };

  const total = board ? Object.values(board).reduce((n, l) => n + l.length, 0) - board.done.length : 0;
  const loading = !board || (synced === false && LANES.every((l) => !board[l.id].length));
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <section className="group/board flex h-full flex-col">
      <header className="flex items-center gap-3 px-6 pb-4 pt-5">
        <div>
          <div className="text-[12px] font-medium text-subtle">{today}</div>
          <h1 className="text-[22px] font-bold tracking-tight">
            {board ? (board.inbox.length ? `${board.inbox.length} to triage` : 'All triaged ✨') : 'Board'}
            <span className="ml-2 text-[14px] font-medium text-subtle">{total} open</span>
          </h1>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex h-8 items-center gap-2 rounded-lg bg-hover px-2.5 focus-within:bg-bg focus-within:ring-2 focus-within:ring-accent/40">
            <Search className="h-3.5 w-3.5 text-subtle" />
            <input
              id="search-input"
              value={ui.query}
              onChange={(e) => ui.setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && (ui.setQuery(''), e.currentTarget.blur())}
              placeholder="Filter board"
              className="w-40 bg-transparent text-[13px] outline-none placeholder:text-subtle"
            />
            {ui.query && (
              <button aria-label="Clear" onClick={() => ui.setQuery('')} className="text-subtle hover:text-fg">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Button
            onClick={() => void runAutoSort()}
            disabled={sorting}
            title={
              aiReady
                ? `Sort the inbox with ${AI_NAMES[ui.aiProvider]}`
                : 'Sort with rules (set up AI in Settings for smarter sorting)'
            }
          >
            <Sparkles className={cn('text-violet-500', sorting && 'animate-spin')} />
            {sorting ? 'Sorting…' : 'Auto-sort'}
          </Button>
          <Button variant="primary" onClick={() => ui.openComposer()}>
            <SquarePen /> Compose
          </Button>
          <button
            className={cn(
              'ml-1 grid h-8 w-8 place-items-center rounded-lg border transition active:scale-95',
              ui.boardSplit ? 'border-accent/40 bg-accent/10 text-accent' : 'border-border text-subtle hover:text-fg',
            )}
            title={ui.boardSplit ? 'Open conversations in a sheet' : 'Open conversations side by side'}
            aria-pressed={ui.boardSplit}
            onClick={() => ui.setBoardSplit(!ui.boardSplit)}
          >
            <PanelRight className="h-4 w-4" />
          </button>
          <div className="flex rounded-lg border border-border p-0.5">
            <button className="grid h-7 w-7 place-items-center rounded-md bg-hover text-fg" title="Board">
              <Columns3 className="h-4 w-4" />
            </button>
            <button
              className="grid h-7 w-7 place-items-center rounded-md text-subtle hover:text-fg"
              title="Classic layout (V)"
              onClick={() => ui.setLayout('classic')}
            >
              <Rows3 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-6 pb-6">
          {LANES.map((lane) => {
            const threads = board?.[lane.id] ?? [];
            const pulseAt = threads.reduce<number | undefined>((max, t) => {
              const at = recentFlash(t.id);
              return at && (!max || at > max) ? at : max;
            }, undefined);
            return (
              <Column key={lane.id} lane={lane} threads={threads} pulseAt={pulseAt} loading={loading}>
                <AnimatePresence initial={false}>
                  {threads.map((t) => (
                    <Card
                      key={t.id}
                      thread={t}
                      account={accountById.get(t.accountId)}
                      showAccount={accounts.length > 1}
                      density={ui.density}
                      selected={t.id === ui.selectedThreadId}
                      faded={lane.id === 'done'}
                      flashAt={recentFlash(t.id)}
                      color={lane.color}
                      dropped={t.id === justDropped}
                      onOpen={() => ui.select(t.id)}
                    />
                  ))}
                </AnimatePresence>
              </Column>
            );
          })}
        </div>
        {/* Portal: the .glass ancestor's backdrop-filter becomes the containing block for position:fixed and offsets the overlay. */}
        {createPortal(
          <DragOverlay dropAnimation={dropAnimation}>
            {dragging && (
              <div
                className={cn(
                  'w-[284px] rotate-[2.5deg] cursor-grabbing rounded-xl border border-accent/40 bg-elevated shadow-xl ring-1 ring-black/5 will-change-transform',
                  CARD_PAD[ui.density],
                )}
              >
                <CardBody
                  thread={dragging}
                  account={accountById.get(dragging.accountId)}
                  showAccount={accounts.length > 1}
                  density={ui.density}
                />
              </div>
            )}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
    </section>
  );
}
