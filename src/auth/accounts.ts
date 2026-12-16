import { db } from '@/db';
import type { Account, ProviderKind } from '@/lib/types';
import { colorFor } from '@/lib/utils';
import { dropProvider } from '@/providers';
import { useUI } from '@/store/ui';
import { reportError, syncAccount } from '@/sync/engine';
import { authorize, fetchProfile } from './oauth';
import { clearTokens, storeTokens } from './tokens';

export async function addAccount(provider: ProviderKind): Promise<Account> {
  const tokens = await authorize(provider);
  const profile = await fetchProfile(provider, tokens.accessToken);
  const existing = (await db.accounts.toArray()).find(
    (a) => a.provider === provider && a.email.toLowerCase() === profile.email.toLowerCase(),
  );
  const account: Account = {
    id: existing?.id ?? crypto.randomUUID(),
    provider,
    email: profile.email,
    name: profile.name,
    color: existing?.color ?? colorFor(profile.email),
    addedAt: existing?.addedAt ?? Date.now(),
  };
  await storeTokens(account.id, tokens);
  await db.accounts.put(account);
  dropProvider(account.id);
  useUI.getState().markReauth(account.id, false);
  void syncAccount(account).catch((e) => reportError(account, e));
  return account;
}

export async function reconnectAccount(account: Account) {
  const tokens = await authorize(account.provider, account.email);
  await storeTokens(account.id, tokens);
  useUI.getState().markReauth(account.id, false);
  void syncAccount(account).catch((e) => reportError(account, e));
}

export async function removeAccount(account: Account) {
  await clearTokens(account.id);
  dropProvider(account.id);
  await db.transaction('rw', [db.accounts, db.folders, db.threads, db.messages, db.outbox, db.meta], async () => {
    const folderIds = await db.folders.where('accountId').equals(account.id).primaryKeys();
    await db.meta.bulkDelete(folderIds.map((id) => `next:${id}`));
    await db.folders.where('accountId').equals(account.id).delete();
    await db.threads.where('accountId').equals(account.id).delete();
    await db.messages.where('accountId').equals(account.id).delete();
    await db.outbox.where('accountId').equals(account.id).delete();
    await db.accounts.delete(account.id);
  });
  const ui = useUI.getState();
  ui.markReauth(account.id, false);
  ui.setView({ kind: 'inbox' });
}
