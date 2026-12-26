import { AuthRequiredError } from '@/auth/oauth';
import { db } from '@/db';
import type { Draft, Folder, LabelChange, Thread, ThreadAction } from '@/lib/types';
import { errorMessage, fkey } from '@/lib/utils';
import { providerFor } from '@/providers';
import { isTransient } from '@/providers/http';
import { toast, useUI } from '@/store/ui';
import { transformLabel, transformThread } from './transform';

const MAX_ATTEMPTS = 3;

export async function applyThreadAction(thread: Thread, action: ThreadAction) {
  const folders = await db.folders.where('accountId').equals(thread.accountId).toArray();
  const next = transformThread(thread, action, (role) => folders.find((f) => f.role === role)?.id);
  const counted = folders.filter((f) => (f.role === 'inbox' || f.role === 'spam') && f.unread !== undefined);
  const countsIn = (t: Thread, f: Folder) => Number(t.unread && t.folderKeys.includes(f.id));
  const deltas = counted.map((f) => [f, countsIn(next, f) - countsIn(thread, f)] as const).filter(([, d]) => d);
  await db.transaction('rw', [db.threads, db.messages, db.outbox, db.lanes, db.folders], async () => {
    await db.threads.put(next);
    for (const [f, d] of deltas) await db.folders.update(f.id, { unread: Math.max(0, (f.unread ?? 0) + d) });
    if (action === 'markRead' || action === 'markUnread') {
      await db.messages
        .where('threadId')
        .equals(thread.id)
        .modify({ unread: action === 'markUnread' });
    }
    if (action === 'archive') {
      await db.lanes.put({ threadId: thread.id, accountId: thread.accountId, lane: 'done', updatedAt: Date.now() });
    } else if (action === 'moveToInbox' || action === 'trash') {
      await db.lanes.delete(thread.id);
    }
    await db.outbox.add({
      kind: 'modify',
      accountId: thread.accountId,
      threadId: thread.id,
      action,
      createdAt: Date.now(),
      attempts: 0,
    });
  });
  const flushed = flushOutbox();
  if (deltas.length) void flushed.then(() => refreshCounts(thread.accountId));
}

// Server counts can differ from the optimistic ±1 (Graph counts messages, not threads).
async function refreshCounts(accountId: string) {
  const account = await db.accounts.get(accountId);
  if (!account || (await db.outbox.count()) > 0) return;
  const folders = await providerFor(account)
    .listFolders()
    .catch(() => []);
  await Promise.all(folders.map((f) => db.folders.update(f.id, { unread: f.unread })));
}

export async function queuePurge(thread: Thread) {
  await db.transaction('rw', [db.threads, db.messages, db.outbox, db.lanes], async () => {
    await db.threads.delete(thread.id);
    await db.messages.where('threadId').equals(thread.id).delete();
    await db.lanes.delete(thread.id);
    await db.outbox.add({
      kind: 'purge',
      accountId: thread.accountId,
      threadId: thread.id,
      remoteId: thread.remoteId,
      messageRemoteIds: thread.messageRemoteIds,
      createdAt: Date.now(),
      attempts: 0,
    });
  });
  void flushOutbox();
}

export async function queueSend(draft: Draft, draftId?: string) {
  await db.outbox.add({ kind: 'send', accountId: draft.accountId, draft, draftId, createdAt: Date.now(), attempts: 0 });
  void flushOutbox();
}

export async function queueDeleteDraft(accountId: string, draftId: string) {
  await db.outbox.add({ kind: 'deleteDraft', accountId, draftId, createdAt: Date.now(), attempts: 0 });
  void flushOutbox();
}

export async function applyLabelChange(thread: Thread, folder: Folder, mode: LabelChange['mode'], from?: Folder) {
  const account = await db.accounts.get(thread.accountId);
  if (!account) return;
  const inbox = await db.folders
    .where('accountId')
    .equals(thread.accountId)
    .filter((f) => f.role === 'inbox')
    .first();
  const exclusive = account.provider === 'outlook';
  // Gmail can only drop the inbox or a user label when moving; system views like Sent stay.
  const leaves = from && (from.role === 'inbox' || from.role === 'custom') && from.id !== folder.id ? from : inbox;
  const next = transformLabel(thread, { mode, folderKey: folder.id, fromKey: leaves?.id }, { exclusive, inboxKey: inbox?.id });
  await db.transaction('rw', [db.threads, db.outbox, db.lanes], async () => {
    await db.threads.put(next);
    if (mode !== 'add' && inbox && !next.folderKeys.includes(inbox.id)) await db.lanes.delete(thread.id);
    await db.outbox.add({
      kind: 'label',
      accountId: thread.accountId,
      threadId: thread.id,
      change: { mode, folderRemoteId: folder.remoteId, fromRemoteId: leaves?.remoteId },
      createdAt: Date.now(),
      attempts: 0,
    });
  });
  void flushOutbox();
}

async function viewSent(accountId: string, threadRemoteId?: string) {
  const [account, sent] = await Promise.all([
    db.accounts.get(accountId),
    db.folders
      .where('accountId')
      .equals(accountId)
      .filter((f) => f.role === 'sent')
      .first(),
  ]);
  if (!account || !sent) return;
  const ui = useUI.getState();
  ui.setLayout('classic');
  ui.setView({ kind: 'folder', folderId: sent.id });
  const { syncFolder } = await import('./engine');
  await syncFolder(account, sent).catch(() => undefined);
  if (threadRemoteId) useUI.getState().select(fkey(accountId, threadRemoteId));
}

let flushing: Promise<void> | null = null;

export function flushOutbox(): Promise<void> {
  flushing ??= run().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function run() {
  const ops = await db.outbox.orderBy('id').toArray();
  for (const op of ops) {
    const account = await db.accounts.get(op.accountId);
    if (!account) {
      await db.outbox.delete(op.id!);
      continue;
    }
    try {
      const provider = providerFor(account);
      if (op.kind === 'send') {
        const { threadRemoteId } = await provider.send(op.draft, op.draftId);
        const accountId = op.accountId;
        toast('Message sent', { action: { label: 'View', run: () => void viewSent(accountId, threadRemoteId) } });
        if (op.draftId) void import('./engine').then((m) => m.syncDrafts(accountId));
      } else if (op.kind === 'purge') {
        await provider.purge(op);
      } else if (op.kind === 'deleteDraft') {
        await provider.deleteDraft(op.draftId);
        const accountId = op.accountId;
        void import('./engine').then((m) => m.syncDrafts(accountId));
      } else if (op.kind === 'label') {
        const thread = await db.threads.get(op.threadId);
        if (thread) await provider.label(thread, op.change);
      } else {
        const thread = await db.threads.get(op.threadId);
        if (thread) await provider.modify(thread, op.action);
      }
      await db.outbox.delete(op.id!);
    } catch (e) {
      // Keep order intact: stop here and retry the whole queue on the next sync tick.
      if (e instanceof AuthRequiredError) useUI.getState().markReauth(e.accountId, true);
      if (isTransient(e)) return;
      const attempts = op.attempts + 1;
      const message = errorMessage(e);
      if (attempts < MAX_ATTEMPTS) {
        await db.outbox.update(op.id!, (o) => {
          o.attempts = attempts;
          o.lastError = message;
        });
        continue;
      }
      await db.outbox.delete(op.id!);
      if (op.kind === 'send') {
        toast(`Couldn't send "${op.draft.subject || '(no subject)'}": ${message}`, { tone: 'error' });
        const { html, text: _text, ...rest } = op.draft;
        useUI.getState().openComposer({ ...rest, html, draftId: op.draftId, mode: 'window' });
      } else {
        toast(`Action failed: ${message}`, { tone: 'error' });
      }
    }
  }
}
