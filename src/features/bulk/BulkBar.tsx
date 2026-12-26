import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, FolderInput, Mail, MailOpen, Star, Tag, Trash2, X, type LucideIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { db } from '@/db';
import { useTrashIds } from '@/hooks/data';
import type { Thread, ThreadAction } from '@/lib/types';
import { useUI } from '@/store/ui';
import { runBulkAction } from '@/sync/actions';
import { LANES, moveManyToLane } from '@/sync/lanes';

function BarButton({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-lg text-white/80 transition hover:bg-white/15 hover:text-white active:scale-95 dark:text-[#16131f]/75 dark:hover:bg-black/10 dark:hover:text-[#16131f]"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/** Floating actions for the multi-selection (classic list and board). */
export function BulkBar() {
  const ids = useUI((s) => s.selectedIds);
  const layout = useUI((s) => s.layout);
  const trashIds = useTrashIds();
  const threads = useLiveQuery(async () => (await db.threads.bulkGet(ids)).filter((t): t is Thread => !!t), [ids]);
  const list = threads ?? [];
  const show = ids.length > 0;
  const allTrashed = list.length > 0 && list.every((t) => t.folderKeys.some((k) => trashIds.has(k)));
  const anyUnread = list.some((t) => t.unread);
  const allStarred = list.length > 0 && list.every((t) => t.starred);

  const clear = () => useUI.getState().clearSelection();
  const run =
    (action: ThreadAction, removes = false) =>
    () => {
      void runBulkAction(list, action);
      if (removes) clear();
    };
  const label = (mode: 'label' | 'move') => () => useUI.getState().openLabelMenu({ mode, threadIds: ids });

  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div
          key="bulk"
          role="toolbar"
          aria-label="Selected conversations"
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-white/15 bg-[#16131f]/85 p-1.5 pl-4 text-white shadow-[0_20px_50px_-15px_rgba(30,10,80,0.6)] backdrop-blur-xl dark:bg-white/85 dark:text-[#16131f]"
        >
          <span className="mr-2 text-[13px] font-semibold tabular-nums">{ids.length} selected</span>
          {allTrashed ? (
            <BarButton icon={ArchiveRestore} label="Move to Inbox (E)" onClick={run('moveToInbox', true)} />
          ) : (
            <>
              <BarButton icon={Archive} label="Archive (E)" onClick={run('archive', true)} />
              <BarButton icon={Trash2} label="Delete (#)" onClick={run('trash', true)} />
            </>
          )}
          <BarButton
            icon={anyUnread ? MailOpen : Mail}
            label={anyUnread ? 'Mark as read (U)' : 'Mark as unread (U)'}
            onClick={run(anyUnread ? 'markRead' : 'markUnread')}
          />
          <BarButton icon={Star} label={allStarred ? 'Unstar (S)' : 'Star (S)'} onClick={run(allStarred ? 'unstar' : 'star')} />
          <BarButton icon={Tag} label="Label (L)" onClick={label('label')} />
          <BarButton icon={FolderInput} label="Move to (M)" onClick={label('move')} />
          {layout === 'board' && (
            <span className="ml-1 flex items-center gap-1 border-l border-white/15 pl-2 dark:border-black/10">
              {LANES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  title={`Move to ${l.title} (${l.key})`}
                  aria-label={`Move to ${l.title}`}
                  onClick={() => {
                    void moveManyToLane(list, l.id);
                    clear();
                  }}
                  className="grid h-8 w-8 place-items-center rounded-lg transition hover:bg-white/15 active:scale-95 dark:hover:bg-black/10"
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
                </button>
              ))}
            </span>
          )}
          <span className="mx-1 h-5 w-px bg-white/15 dark:bg-black/10" />
          <BarButton icon={X} label="Clear selection (Esc)" onClick={clear} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
