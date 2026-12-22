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
