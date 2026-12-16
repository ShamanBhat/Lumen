import type { FolderRole, Thread, ThreadAction } from '@/lib/types';

/** Local, optimistic result of applying an action to a thread. */
export function transformThread(
  t: Thread,
  action: ThreadAction,
  folderFor: (role: FolderRole) => string | undefined,
): Thread {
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
