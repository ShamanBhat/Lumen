import { db } from '@/db';
import type { Draft, Thread } from '@/lib/types';
import { providerFor } from '@/providers';
import { queueDeleteDraft } from './outbox';

interface Saver {
  accountId: string;
  draftId?: string;
  pending?: Draft;
  chain: Promise<void>;
}

/** One saver per composer key; saves run one at a time and only the latest content is sent. */
const savers = new Map<string, Saver>();

export function saveDraft(key: string, draft: Draft, knownId?: string): Promise<string | undefined> {
  let s = savers.get(key);
  if (s && s.accountId !== draft.accountId) {
    // Switched "From" account: the old account's draft can't be reused.
    const old = s;
    void old.chain.then(() => (old.draftId ? queueDeleteDraft(old.accountId, old.draftId) : undefined));
    s = undefined;
  }
  if (!s) {
    s = { accountId: draft.accountId, draftId: knownId, chain: Promise.resolve() };
    savers.set(key, s);
  }
  const entry = s;
  entry.pending = draft;
  const run = entry.chain.then(async () => {
    const next = entry.pending;
    if (!next) return;
    entry.pending = undefined;
    const account = await db.accounts.get(next.accountId);
    if (!account) return;
    const created = !entry.draftId;
    entry.draftId = await providerFor(account).saveDraft(next, entry.draftId);
    if (created) void import('./engine').then((m) => m.syncDrafts(next.accountId));
  });
  entry.chain = run.catch(() => undefined);
  return run.then(() => entry.draftId);
}

/** Waits for in-flight saves, forgets the composer and returns the final draft id. */
export async function settleDraft(key: string, knownId?: string): Promise<string | undefined> {
  const s = savers.get(key);
  savers.delete(key);
  if (!s) return knownId;
  await s.chain;
  return s.draftId ?? knownId;
}

export async function discardDraft(key: string, accountId: string | undefined, knownId?: string) {
  const s = savers.get(key);
  const id = await settleDraft(key, knownId);
  const owner = s?.accountId ?? accountId;
  if (id && owner) await queueDeleteDraft(owner, id);
}

export async function loadDraft(thread: Thread) {
  const account = await db.accounts.get(thread.accountId);
  return account ? providerFor(account).getDraft(thread) : null;
}
