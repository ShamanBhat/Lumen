import { db } from '@/db';
import type { Account, Folder, FolderRole, Thread, ThreadAction } from '@/lib/types';
import { providerFor } from '@/providers';
import { toast, useUI } from '@/store/ui';
import { runBulkAction } from './actions';
import { applyLabelChange } from './outbox';

const ROLE_ACTION: Partial<Record<FolderRole, ThreadAction>> = {
  inbox: 'moveToInbox',
  archive: 'archive',
  trash: 'trash',
  starred: 'star',
};

export async function createLabel(account: Account, name: string): Promise<Folder> {
  const existing = await db.folders
    .where('accountId')
    .equals(account.id)
    .filter((f) => f.role === 'custom' && f.name.toLowerCase() === name.toLowerCase())
    .first();
  if (existing) return existing;
  const folder = await providerFor(account).createFolder(name);
  await db.folders.put(folder);
  return folder;
}

async function viewFolder(): Promise<Folder | undefined> {
  const view = useUI.getState().view;
  return view.kind === 'folder' && useUI.getState().layout === 'classic' ? db.folders.get(view.folderId) : undefined;
}

/** Drag-and-drop / "Move to": system folders map to their action, labels and user folders move. */
export async function moveThreadsToFolder(threads: Thread[], folder: Folder) {
  const action = ROLE_ACTION[folder.role];
  if (action) return runBulkAction(threads, action);
  const targets = threads.filter((t) => t.accountId === folder.accountId && !t.folderKeys.includes(folder.id));
  if (!targets.length) return;
  const [account, folders, from] = await Promise.all([
    db.accounts.get(folder.accountId),
    db.folders.where('accountId').equals(folder.accountId).toArray(),
    viewFolder(),
  ]);
  const inbox = folders.find((f) => f.role === 'inbox');
  const exclusive = account?.provider === 'outlook';
  const origins = targets.map((t) =>
    exclusive
      ? folders.find((f) => t.folderKeys.includes(f.id))
      : [from, inbox].find((f) => f && t.folderKeys.includes(f.id) && (f.role === 'inbox' || f.role === 'custom')),
  );
  const ui = useUI.getState();
  if (ui.selectedThreadId && targets.some((t) => t.id === ui.selectedThreadId)) {
    const gone = new Set(targets.map((t) => t.id));
    const i = ui.visibleIds.indexOf(ui.selectedThreadId);
    const rest = ui.visibleIds.filter((id) => !gone.has(id));
    ui.select(rest[Math.min(i, rest.length - 1)] ?? null);
  }
  await Promise.all(targets.map((t, i) => applyLabelChange(t, folder, 'move', origins[i] ?? from)));
  toast(targets.length === 1 ? `Moved to ${folder.name}` : `${targets.length} conversations moved to ${folder.name}`, {
    action: {
      label: 'Undo',
      run: async () => {
        for (const [i, t] of targets.entries()) {
          const current = await db.threads.get(t.id);
          if (!current) continue;
          const origin = origins[i];
          if (origin) await applyLabelChange(current, origin, 'move', folder);
          else await applyLabelChange(current, folder, 'remove');
        }
      },
    },
  });
}

/** Gmail label checkbox: add or remove without moving. */
export async function setLabel(threads: Thread[], folder: Folder, on: boolean) {
  const targets = threads.filter((t) => t.accountId === folder.accountId && t.folderKeys.includes(folder.id) !== on);
  if (!targets.length) return;
  await Promise.all(targets.map((t) => applyLabelChange(t, folder, on ? 'add' : 'remove')));
  toast(on ? `Labeled "${folder.name}"` : `Removed "${folder.name}"`, {
    action: {
      label: 'Undo',
      run: async () => {
        for (const t of targets) {
          const current = await db.threads.get(t.id);
          if (current) await applyLabelChange(current, folder, on ? 'remove' : 'add');
        }
      },
    },
  });
}
