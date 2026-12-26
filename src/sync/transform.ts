import type { FolderRole, Thread, ThreadAction } from '@/lib/types';

/** Local, optimistic result of applying an action to a thread. */
export function transformThread(t: Thread, action: ThreadAction, folderFor: (role: FolderRole) => string | undefined): Thread {
  const keys = new Set(t.folderKeys);
  const add = (id?: string) => id && keys.add(id);
  const del = (id?: string) => id && keys.delete(id);
  let { unread, starred } = t;

  switch (action) {
    case 'archive':
      del(folderFor('inbox'));
      add(folderFor('archive'));
      break;
    case 'trash':
      keys.clear();
      add(folderFor('trash'));
      break;
    case 'moveToInbox':
      del(folderFor('trash'));
      del(folderFor('archive'));
      add(folderFor('inbox'));
      break;
    case 'markRead':
      unread = false;
      break;
    case 'markUnread':
      unread = true;
      break;
    case 'star':
      starred = true;
      add(folderFor('starred'));
      break;
    case 'unstar':
      starred = false;
      del(folderFor('starred'));
      break;
  }
  return { ...t, unread, starred, folderKeys: [...keys] };
}

/** Optimistic label/folder change; `exclusive` = a thread lives in one folder (Outlook). */
export function transformLabel(
  t: Thread,
  change: { mode: 'add' | 'remove' | 'move'; folderKey: string; fromKey?: string },
  opts: { exclusive: boolean; inboxKey?: string },
): Thread {
  const keys = new Set(t.folderKeys);
  const { mode, folderKey } = change;
  if (opts.exclusive && mode !== 'remove') {
    keys.clear();
    keys.add(folderKey);
  } else if (mode === 'remove') {
    keys.delete(folderKey);
    if (opts.exclusive && opts.inboxKey) keys.add(opts.inboxKey);
  } else {
    if (mode === 'move') {
      const from = change.fromKey ?? opts.inboxKey;
      if (from) keys.delete(from);
    }
    keys.add(folderKey);
  }
  return { ...t, folderKeys: [...keys] };
}
