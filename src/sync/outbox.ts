import { db } from '@/db';
import type { Draft, Thread, ThreadAction } from '@/lib/types';
import { errorMessage } from '@/lib/utils';
import { providerFor } from '@/providers';
import { isTransient } from '@/providers/http';
import { toast, useUI } from '@/store/ui';
import { transformThread } from './transform';

const MAX_ATTEMPTS = 3;

export async function applyThreadAction(thread: Thread, action: ThreadAction) {
  const folders = await db.folders.where('accountId').equals(thread.accountId).toArray();
  const next = transformThread(thread, action, (role) => folders.find((f) => f.role === role)?.id);
  await db.transaction('rw', [db.threads, db.messages, db.outbox, db.lanes], async () => {
    await db.threads.put(next);
    if (action === 'markRead' || action === 'markUnread') {
      await db.messages.where('threadId').equals(thread.id).modify({ unread: action === 'markUnread' });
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
  void flushOutbox();
}

export async function queueSend(draft: Draft) {
  await db.outbox.add({ kind: 'send', accountId: draft.accountId, draft, createdAt: Date.now(), attempts: 0 });
  void flushOutbox();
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
        await provider.send(op.draft);
        toast('Message sent');
      } else {
        const thread = await db.threads.get(op.threadId);
        if (thread) await provider.modify(thread, op.action);
      }
      await db.outbox.delete(op.id!);
    } catch (e) {
      // Keep order intact: stop here and retry the whole queue on the next sync tick.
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
        useUI.getState().openComposer({ ...rest, html });
      } else {
        toast(`Action failed: ${message}`, { tone: 'error' });
      }
    }
  }
}
