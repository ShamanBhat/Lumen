import { getAccessToken } from '@/auth/tokens';
import type { Account } from '@/lib/types';
import { DemoProvider } from './demo';
import { GmailProvider } from './gmail';
import { GraphProvider } from './graph';
import type { MailProvider } from './types';

const cache = new Map<string, MailProvider>();

export function providerFor(account: Account): MailProvider {
  let provider = cache.get(account.id);
  if (!provider) {
    const getToken = (force?: boolean) => getAccessToken(account, force);
    provider = account.demo
      ? new DemoProvider(account)
      : account.provider === 'gmail'
        ? new GmailProvider(account, getToken)
        : new GraphProvider(account, getToken);
    cache.set(account.id, provider);
  }
  return provider;
}

export function dropProvider(accountId: string) {
  cache.delete(accountId);
}

export type { MailProvider, ThreadPage } from './types';
