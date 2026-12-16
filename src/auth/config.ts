import { isTauri } from '@/platform';

const env = import.meta.env;

export const GOOGLE = {
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  userInfoUrl: 'https://www.googleapis.com/oauth2/v3/userinfo',
  scopes: ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/gmail.modify'],
  webClientId: env.VITE_GOOGLE_WEB_CLIENT_ID,
  desktopClientId: env.VITE_GOOGLE_DESKTOP_CLIENT_ID,
  // Google documents installed-app client secrets as non-confidential; PKCE is what protects the flow.
  desktopClientSecret: env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET,
};

export const MICROSOFT = {
  authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scopes: ['openid', 'profile', 'email', 'offline_access', 'User.Read', 'Mail.ReadWrite', 'Mail.Send'],
  clientId: env.VITE_MS_CLIENT_ID,
};

export function providerConfigured(provider: 'gmail' | 'outlook'): boolean {
  if (provider === 'outlook') return !!MICROSOFT.clientId;
  return isTauri ? !!(GOOGLE.desktopClientId && GOOGLE.desktopClientSecret) : !!GOOGLE.webClientId;
}
