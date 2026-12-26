import { db } from '@/db';
import { dustOut } from '@/lib/dust';
import type { Thread, ThreadAction } from '@/lib/types';
import { toast, useUI } from '@/store/ui';
import { applyThreadAction, queuePurge } from './outbox';

const UNDO: Partial<Record<ThreadAction, ThreadAction>> = { archive: 'moveToInbox', trash: 'moveToInbox' };
const LABEL: Partial<Record<ThreadAction, string>> = { archive: 'Archived', trash: 'Moved to Trash' };

function selectNext(id: string) {
  const ui = useUI.getState();
  if (ui.selectedThreadId !== id) return;
  const i = ui.visibleIds.indexOf(id);
  ui.select(ui.visibleIds[i + 1] ?? ui.visibleIds[i - 1] ?? null);
}

export async function isTrashed(thread: Thread) {
  const trash = await db.folders
    .where('accountId')
    .equals(thread.accountId)
    .filter((f) => f.role === 'trash')
    .first();
  return !!trash && thread.folderKeys.includes(trash.id);
}

export async function runThreadAction(thread: Thread, action: ThreadAction, opts: { silent?: boolean } = {}) {
  // Snapshot before the selection moves and the row is removed.
  if (action === 'trash') dustOut(thread.id);
  const removes = action === 'archive' || action === 'trash';
  if (removes) selectNext(thread.id);
  await applyThreadAction(thread, action);
  const undo = UNDO[action];
  if (!opts.silent && removes && undo) {
    toast(LABEL[action]!, {
      action: {
        label: 'Undo',
        run: async () => {
          const current = await db.threads.get(thread.id);
          if (current) await applyThreadAction(current, undo);
        },
      },
    });
  }
}

export const toggleStar = (t: Thread) => runThreadAction(t, t.starred ? 'unstar' : 'star');
export const toggleRead = (t: Thread) => runThreadAction(t, t.unread ? 'markRead' : 'markUnread');

const BULK_LABEL: Partial<Record<ThreadAction, string>> = {
  archive: 'archived',
  trash: 'moved to Trash',
  moveToInbox: 'moved to Inbox',
};
const BULK_UNDO: Partial<Record<ThreadAction, ThreadAction>> = { ...UNDO, moveToInbox: 'archive' };

/** One action over the multi-selection with a single undo toast. */
export async function runBulkAction(threads: Thread[], action: ThreadAction) {
  if (threads.length === 1 && action !== 'moveToInbox') return runThreadAction(threads[0], action);
  const removes = action === 'archive' || action === 'trash' || action === 'moveToInbox';
  if (action === 'trash') threads.forEach((t) => dustOut(t.id));
  const ui = useUI.getState();
  if (removes && ui.selectedThreadId && threads.some((t) => t.id === ui.selectedThreadId)) {
    const gone = new Set(threads.map((t) => t.id));
    const i = ui.visibleIds.indexOf(ui.selectedThreadId);
    const rest = ui.visibleIds.filter((id) => !gone.has(id));
    ui.select(rest[Math.min(i, rest.length - 1)] ?? null);
  }
  // Undoing "Move to Inbox" sends trashed threads back to Trash, the rest back to the archive.
  const before = new Map(threads.map((t) => [t.id, t]));
  await Promise.all(threads.map((t) => applyThreadAction(t, action)));
  const label = BULK_LABEL[action];
  const undo = BULK_UNDO[action];
  if (!label || !undo) return;
  const n = threads.length;
  toast(`${n} conversation${n === 1 ? '' : 's'} ${label}`, {
    action: {
      label: 'Undo',
      run: async () => {
        for (const t of threads) {
          const current = await db.threads.get(t.id);
          if (!current) continue;
          const wasTrashed = action === 'moveToInbox' && (await isTrashed(before.get(t.id)!));
          await applyThreadAction(current, wasTrashed ? 'trash' : undo);
        }
      },
    },
  });
}

export async function restoreFromTrash(thread: Thread) {
  selectNext(thread.id);
  await applyThreadAction(thread, 'moveToInbox');
  toast('Moved to Inbox', {
    action: {
      label: 'Undo',
      run: async () => {
        const current = await db.threads.get(thread.id);
        if (current) await applyThreadAction(current, 'trash');
      },
    },
  });
}

export async function deleteForever(thread: Thread) {
  dustOut(thread.id);
  selectNext(thread.id);
  await queuePurge(thread);
  toast('Deleted forever');
}

/** E: archive, or restore when the thread is already in Trash. */
export async function archiveOrRestore(thread: Thread) {
  if (await isTrashed(thread)) await restoreFromTrash(thread);
  else await runThreadAction(thread, 'archive');
}

/** #: move to Trash, or ask to delete forever when it's already there. */
export async function trashOrPurge(thread: Thread) {
  if (await isTrashed(thread)) useUI.getState().askPurge(thread.id);
  else await runThreadAction(thread, 'trash');
}
