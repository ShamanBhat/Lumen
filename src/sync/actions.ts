import { db } from '@/db';
import { dustOut } from '@/lib/dust';
import type { Thread, ThreadAction } from '@/lib/types';
import { toast, useUI } from '@/store/ui';
import { applyThreadAction } from './outbox';

const UNDO: Partial<Record<ThreadAction, ThreadAction>> = { archive: 'moveToInbox', trash: 'moveToInbox' };
const LABEL: Partial<Record<ThreadAction, string>> = { archive: 'Archived', trash: 'Moved to Trash' };

export async function runThreadAction(thread: Thread, action: ThreadAction, opts: { silent?: boolean } = {}) {
  // Snapshot before the selection moves and the row is removed.
  if (action === 'trash') dustOut(thread.id);
  const removes = action === 'archive' || action === 'trash';
  if (removes) {
    const ui = useUI.getState();
    if (ui.selectedThreadId === thread.id) {
      const i = ui.visibleIds.indexOf(thread.id);
      ui.select(ui.visibleIds[i + 1] ?? ui.visibleIds[i - 1] ?? null);
    }
  }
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
