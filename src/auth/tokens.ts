import type { Account } from '@/lib/types';
import { platform } from '@/platform';
import { useUI } from '@/store/ui';
import { AuthRequiredError, refreshTokens, type TokenSet } from './oauth';

// Access tokens stay in memory; only refresh tokens go to the OS keychain (like Apple Mail).
const cache = new Map<string, TokenSet>();
const inflight = new Map<string, Promise<TokenSet>>();

const refreshKey = (id: string) => `refresh:${id}`;
const accessKey = (id: string) => `access:${id}`;

export async function storeTokens(accountId: string, tokens: TokenSet) {
  cache.set(accountId, tokens);
  if (tokens.refreshToken) await platform.secureSet(refreshKey(accountId), tokens.refreshToken);
  if (platform.kind === 'web') {
    await platform.secureSet(accessKey(accountId), JSON.stringify({ accessToken: tokens.accessToken, expiresAt: tokens.expiresAt }));
  }
}

export async function clearTokens(accountId: string) {
  cache.delete(accountId);
  await platform.secureDelete(refreshKey(accountId));
  await platform.secureDelete(accessKey(accountId));
}

export async function getAccessToken(account: Account, force = false): Promise<string> {
  let tokens = cache.get(account.id);
  if (!tokens && platform.kind === 'web') {
    const raw = await platform.secureGet(accessKey(account.id));
    if (raw) {
      tokens = JSON.parse(raw) as TokenSet;
      cache.set(account.id, tokens);
    }
  }
  if (!force && tokens && tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken;

  let pending = inflight.get(account.id);
  if (!pending) {
    pending = (async () => {
      const refreshToken = await platform.secureGet(refreshKey(account.id));
      if (!refreshToken) throw new AuthRequiredError(account.id);
      let fresh: TokenSet;
      try {
        fresh = await refreshTokens(account.provider, refreshToken);
      } catch (e) {
        // Network failures (TypeError / Tauri string errors) are transient; anything else means the grant is dead.
        if (e instanceof Error && !(e instanceof TypeError)) throw new AuthRequiredError(account.id);
        throw e;
      }
      await storeTokens(account.id, fresh);
      return fresh;
    })()
      .catch((e) => {
        if (e instanceof AuthRequiredError) useUI.getState().markReauth(account.id, true);
        throw e;
      })
      .finally(() => inflight.delete(account.id));
    inflight.set(account.id, pending);
  }
  return (await pending).accessToken;
}
