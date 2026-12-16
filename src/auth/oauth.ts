import { bytesToB64, toB64url } from '@/lib/encoding';
import type { ProviderKind } from '@/lib/types';
import { platform } from '@/platform';
import { GOOGLE, MICROSOFT } from './config';

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export class AuthRequiredError extends Error {
  constructor(public accountId: string) {
    super('This account needs to be reconnected');
    this.name = 'AuthRequiredError';
  }
}

const randomString = (bytes: number) => toB64url(bytesToB64(crypto.getRandomValues(new Uint8Array(bytes))));

async function pkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return toB64url(bytesToB64(new Uint8Array(digest)));
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

function checkCallback(params: URLSearchParams, state: string) {
  const error = params.get('error');
  if (error) throw new Error(params.get('error_description') ?? error);
  if (params.get('state') !== state) throw new Error('Sign-in failed: state mismatch');
}

function parseTokenResponse({ status, body }: { status: number; body: string }): TokenSet {
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(body);
  } catch {
    /* non-JSON error page */
  }
  if (status >= 400 || typeof data.access_token !== 'string') {
    throw new Error(String(data.error_description ?? data.error ?? `Token request failed (${status})`));
  }
  return {
    accessToken: data.access_token as string,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
}

export async function authorize(provider: ProviderKind, loginHint?: string): Promise<TokenSet> {
  const state = randomString(24);

  // Browsers can't hold a Google client secret, so the web build uses the token-only flow (no refresh token).
  if (provider === 'gmail' && platform.kind === 'web') {
    const clientId = required(GOOGLE.webClientId, 'VITE_GOOGLE_WEB_CLIENT_ID');
    const { callbackUrl } = await platform.authorize({
      loopbackHost: '127.0.0.1',
      buildUrl: (redirectUri) => {
        const p = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'token',
          scope: GOOGLE.scopes.join(' '),
          state,
          include_granted_scopes: 'true',
        });
        if (loginHint) p.set('login_hint', loginHint);
        else p.set('prompt', 'select_account');
        return `${GOOGLE.authUrl}?${p}`;
      },
    });
    const params = new URLSearchParams(new URL(callbackUrl).hash.slice(1));
    checkCallback(params, state);
    return {
      accessToken: required(params.get('access_token') ?? undefined, 'access_token'),
      expiresAt: Date.now() + Number(params.get('expires_in') ?? 3600) * 1000,
    };
  }

  const isGoogle = provider === 'gmail';
  const clientId = isGoogle
    ? required(GOOGLE.desktopClientId, 'VITE_GOOGLE_DESKTOP_CLIENT_ID')
    : required(MICROSOFT.clientId, 'VITE_MS_CLIENT_ID');
  const verifier = randomString(48);
  const challenge = await pkceChallenge(verifier);

  const { callbackUrl, redirectUri } = await platform.authorize({
    loopbackHost: isGoogle ? '127.0.0.1' : 'localhost',
    buildUrl: (redirectUri) => {
      const p = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: (isGoogle ? GOOGLE : MICROSOFT).scopes.join(' '),
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      if (isGoogle) {
        p.set('access_type', 'offline');
        p.set('prompt', 'consent');
      } else {
        p.set('response_mode', 'query');
        if (!loginHint) p.set('prompt', 'select_account');
      }
      if (loginHint) p.set('login_hint', loginHint);
      return `${isGoogle ? GOOGLE.authUrl : MICROSOFT.authUrl}?${p}`;
    },
  });

  const params = new URL(callbackUrl).searchParams;
  checkCallback(params, state);
  const form: Record<string, string> = {
    client_id: clientId,
    grant_type: 'authorization_code',
    code: required(params.get('code') ?? undefined, 'authorization code'),
    redirect_uri: redirectUri,
    code_verifier: verifier,
  };
  if (isGoogle) form.client_secret = required(GOOGLE.desktopClientSecret, 'VITE_GOOGLE_DESKTOP_CLIENT_SECRET');
  else form.scope = MICROSOFT.scopes.join(' ');

  return parseTokenResponse(await platform.tokenRequest(isGoogle ? GOOGLE.tokenUrl : MICROSOFT.tokenUrl, form));
}

export async function refreshTokens(provider: ProviderKind, refreshToken: string): Promise<TokenSet> {
  const form: Record<string, string> =
    provider === 'gmail'
      ? {
          client_id: required(GOOGLE.desktopClientId, 'VITE_GOOGLE_DESKTOP_CLIENT_ID'),
          client_secret: required(GOOGLE.desktopClientSecret, 'VITE_GOOGLE_DESKTOP_CLIENT_SECRET'),
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }
      : {
          client_id: required(MICROSOFT.clientId, 'VITE_MS_CLIENT_ID'),
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          scope: MICROSOFT.scopes.join(' '),
        };
  const tokens = parseTokenResponse(
    await platform.tokenRequest(provider === 'gmail' ? GOOGLE.tokenUrl : MICROSOFT.tokenUrl, form),
  );
  return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken };
}

export async function fetchProfile(provider: ProviderKind, accessToken: string): Promise<{ email: string; name: string }> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  if (provider === 'gmail') {
    const res = await fetch(GOOGLE.userInfoUrl, { headers });
    if (!res.ok) throw new Error(`Couldn't load Google profile (${res.status})`);
    const data = (await res.json()) as { email: string; name?: string };
    return { email: data.email, name: data.name ?? data.email };
  }
  const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName', { headers });
  if (!res.ok) throw new Error(`Couldn't load Microsoft profile (${res.status})`);
  const data = (await res.json()) as { displayName?: string; mail?: string; userPrincipalName: string };
  const email = data.mail ?? data.userPrincipalName;
  return { email, name: data.displayName ?? email };
}
