import { AuthRequiredError } from '@/auth/oauth';
import { db } from '@/db';
import type { Account, Folder, Thread } from '@/lib/types';
import { errorMessage, uniq } from '@/lib/utils';
import { platform } from '@/platform';
import { providerFor, type MailProvider } from '@/providers';
import { toast, useUI, type View } from '@/store/ui';
import { flushOutbox } from './outbox';

export const nextKey = (folderId: string) => `next:${folderId}`;

const lastErrorAt = new Map<string, number>();

export function reportError(account: Account, e: unknown) {
  if (e instanceof AuthRequiredError || e instanceof TypeError) return;
  const msg = `${account.email}: ${errorMessage(e)}`;
  const last = lastErrorAt.get(msg) ?? 0;
  if (Date.now() - last < 60_000) return;
  lastErrorAt.set(msg, Date.now());
  toast(msg, { tone: 'error' });
}

/** Writes threads to the cache. Returns threads that are new and unread. */
export async function upsertThreads(provider: MailProvider, threads: Thread[], reconcileFolderId?: string) {
  return db.transaction('rw', db.threads, db.outbox, async () => {
    // Don't clobber optimistic local state for threads with queued actions.
    const pending = new Set((await db.outbox.toArray()).flatMap((o) => ('threadId' in o ? [o.threadId] : [])));
    const incoming = threads.filter((t) => !pending.has(t.id));
    const existing = await db.threads.bulkGet(incoming.map((t) => t.id));
    const merged = incoming.map((t, i) => {
      const e = existing[i];
      if (!e || provider.completeThreads) return t;
      return {
        ...t,
        folderKeys: uniq([...e.folderKeys, ...t.folderKeys]),
        messageRemoteIds: uniq([...e.messageRemoteIds, ...t.messageRemoteIds]),
        messageCount: Math.max(e.messageCount, t.messageCount),
      };
    });
    await db.threads.bulkPut(merged);

    if (reconcileFolderId) {
      const ids = new Set(threads.map((t) => t.id));
      const oldest = threads.length ? Math.min(...threads.map((t) => t.date)) : 0;
      const stale = await db.threads
        .where('folderKeys')
        .equals(reconcileFolderId)
        .filter((t) => !ids.has(t.id) && !pending.has(t.id) && t.date >= oldest)
        .toArray();
      await db.threads.bulkPut(stale.map((t) => ({ ...t, folderKeys: t.folderKeys.filter((k) => k !== reconcileFolderId) })));
    }
    return merged.filter((t, i) => !existing[i] && t.unread);
  });
}

export async function syncFolder(account: Account, folder: Folder, pageToken?: string) {
  const provider = providerFor(account);
  const hadSynced = (await db.meta.get(nextKey(folder.id))) !== undefined;
  const page = await provider.listThreads(folder, { pageToken });
  const fresh = await upsertThreads(provider, page.threads, pageToken ? undefined : folder.id);
  await db.meta.put({ key: nextKey(folder.id), value: page.nextPageToken ?? null });

  if (folder.role === 'inbox' && !pageToken && hadSynced && fresh.length && document.hidden) {
    const first = fresh[0];
    const from = first.participants[first.participants.length - 1];
    void platform.notify(
      fresh.length === 1 ? (from?.name ?? from?.email ?? 'New message') : `${fresh.length} new messages`,
      fresh.length === 1 ? first.subject : account.email,
    );
  }
}

export async function syncAccount(account: Account, extraFolderIds: string[] = []) {
  const folders = await providerFor(account).listFolders();
  await db.transaction('rw', db.folders, async () => {
    const ids = new Set(folders.map((f) => f.id));
    const stale = await db.folders
      .where('accountId')
      .equals(account.id)
      .filter((f) => !ids.has(f.id))
      .primaryKeys();
    await db.folders.bulkDelete(stale);
    await db.folders.bulkPut(folders);
  });
  for (const folder of folders.filter((f) => f.role === 'inbox' || f.role === 'drafts' || extraFolderIds.includes(f.id))) {
    await syncFolder(account, folder);
  }
  useUI.getState().markReauth(account.id, false);
}

/** Refreshes an account's Drafts folder so the sidebar count follows saves, sends and discards. */
export async function syncDrafts(accountId: string) {
  const [account, folder] = await Promise.all([
    db.accounts.get(accountId),
    db.folders
      .where('accountId')
      .equals(accountId)
      .filter((f) => f.role === 'drafts')
      .first(),
  ]);
  if (account && folder) await syncFolder(account, folder).catch(() => undefined);
}

let running: Promise<void> | null = null;

export function currentFolderId(): string | undefined {
  const view = useUI.getState().view;
  return view.kind === 'folder' ? view.folderId : undefined;
}

export function syncAll(): Promise<void> {
  running ??= (async () => {
    const ui = useUI.getState();
    ui.setSyncing(true);
    try {
      await flushOutbox();
      const extra = currentFolderId();
      const accounts = await db.accounts.toArray();
      await Promise.all(accounts.map((a) => syncAccount(a, extra ? [extra] : []).catch((e) => reportError(a, e))));
    } finally {
      useUI.getState().setSyncing(false);
      running = null;
    }
  })();
  return running;
}

export function startBackgroundSync(): () => void {
  const tick = () => {
    if (navigator.onLine) void syncAll();
  };
  tick();
  const timer = setInterval(tick, 60_000);
  window.addEventListener('focus', tick);
  window.addEventListener('online', tick);
  return () => {
    clearInterval(timer);
    window.removeEventListener('focus', tick);
    window.removeEventListener('online', tick);
  };
}

export async function ensureFolderSynced(folderId: string) {
  if ((await db.meta.get(nextKey(folderId))) !== undefined) return;
  const folder = await db.folders.get(folderId);
  const account = folder && (await db.accounts.get(folder.accountId));
  if (!folder || !account) return;
  await syncFolder(account, folder).catch((e) => reportError(account, e));
}

const loadingMore = new Set<string>();

export async function loadMore(view: View) {
  const folders =
    view.kind === 'folder'
      ? [await db.folders.get(view.folderId)]
      : view.kind === 'starred'
        ? []
        : await db.folders.where('role').equals('inbox').toArray();

  await Promise.all(
    folders.map(async (folder) => {
      if (!folder || loadingMore.has(folder.id)) return;
      const token = (await db.meta.get(nextKey(folder.id)))?.value;
      if (typeof token !== 'string') return;
      const account = await db.accounts.get(folder.accountId);
      if (!account) return;
      loadingMore.add(folder.id);
      try {
        await syncFolder(account, folder, token);
      } catch (e) {
        reportError(account, e);
      } finally {
        loadingMore.delete(folder.id);
      }
    }),
  );
}

export async function loadThread(thread: Thread) {
  const account = await db.accounts.get(thread.accountId);
  if (!account) return;
  const messages = await providerFor(account).getThread(thread);
  await db.transaction('rw', db.messages, db.threads, async () => {
    await db.messages.where('threadId').equals(thread.id).delete();
    await db.messages.bulkPut(messages);
    if (messages.length) {
      await db.threads.update(thread.id, (t) => {
        t.messageRemoteIds = messages.map((m) => m.remoteId);
        t.messageCount = messages.length;
      });
    }
  });
}

export async function remoteSearch(query: string): Promise<string[]> {
  const accounts = await db.accounts.toArray();
  const results = await Promise.all(
    accounts.map(async (account) => {
      try {
        const provider = providerFor(account);
        const page = await provider.search(query);
        await upsertThreads(provider, page.threads);
        return page.threads.map((t) => t.id);
      } catch (e) {
        reportError(account, e);
        return [];
      }
    }),
  );
  return results.flat();
}
