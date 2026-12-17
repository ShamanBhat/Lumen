import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { motion } from 'motion/react';
import { MOTION } from '@/lib/motion';
import { Kbd } from '@/components/ui';
import { db } from '@/db';
import { Reader } from '@/features/reader/Reader';
import { useSelectedThread } from '@/hooks/data';
import { cn } from '@/lib/utils';
import { useUI } from '@/store/ui';
import { LANES, moveToLane, resolveLane } from '@/sync/lanes';

function LaneBar() {
  const thread = useSelectedThread();
  const row = useLiveQuery(() => (thread ? db.lanes.get(thread.id) : undefined), [thread?.id]);
  if (!thread) return null;
  const current = resolveLane(thread, row);
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-bg py-2.5 pl-4 pr-14">
      <span className="mr-1 text-[11.5px] font-medium text-subtle">Move to</span>
      {LANES.map((l) => (
        <button
          key={l.id}
          onClick={() => void moveToLane(thread, l.id)}
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-all',
            current === l.id
              ? 'border-transparent text-white shadow-sm'
              : 'border-border text-muted hover:bg-hover hover:text-fg',
          )}
          style={current === l.id ? { background: l.color } : undefined}
        >
          {current !== l.id && <span className="h-1.5 w-1.5 rounded-full" style={{ background: l.color }} />}
          {l.title}
          <span className="opacity-50">{l.key}</span>
        </button>
      ))}
    </div>
  );
}

/** Board split view: the same reader, docked in its own pane beside the lanes. */
export function DockedReader() {
  const select = useUI((s) => s.select);
  return (
    <div className="flex h-full flex-col">
      <LaneBar />
      <div className="relative min-h-0 flex-1">
        <Reader />
      </div>
      <button
        onClick={() => select(null)}
        aria-label="Close"
        title="Close (Esc)"
        className="absolute right-3 top-2 grid h-8 w-8 place-items-center rounded-md text-subtle hover:bg-hover hover:text-fg active:scale-95"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ReaderSheet() {
  const select = useUI((s) => s.select);
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={() => select(null)}
        className="absolute inset-0 z-20 bg-[#1a1040]/10 backdrop-blur-[2px] dark:bg-black/30"
      />
      <motion.aside
        initial={{ x: 60, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 60, opacity: 0 }}
        transition={MOTION.sheet}
        className="absolute inset-y-2 right-2 z-30 flex w-[min(780px,72%)] flex-col overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--sheet)] shadow-[0_30px_90px_-20px_rgba(30,10,80,0.45)] backdrop-blur-2xl"
      >
        <LaneBar />
        <div className="relative min-h-0 flex-1">
          <Reader />
        </div>
        <button
          onClick={() => select(null)}
          aria-label="Close"
          title="Close (Esc)"
          className="absolute right-3 top-2 flex h-8 items-center gap-1.5 rounded-md px-2 text-subtle hover:bg-hover hover:text-fg"
        >
          <Kbd>Esc</Kbd>
          <X className="h-4 w-4" />
        </button>
      </motion.aside>
    </>
  );
}
