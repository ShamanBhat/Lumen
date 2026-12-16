import type { Platform } from './types';

const CHANNEL = 'lumen-oauth';
const CALLBACK_PATH = '/auth/callback';
const prefix = (key: string) => `lumen:${key}`;

export const webPlatform: Platform = {
  kind: 'web',

  authorize({ buildUrl }) {
    const redirectUri = `${location.origin}${CALLBACK_PATH}`;
    const popup = window.open(buildUrl(redirectUri), 'lumen-auth', 'popup,width=520,height=700');
    if (!popup) return Promise.reject(new Error('The sign-in popup was blocked. Allow popups and try again.'));
    // BroadcastChannel survives the COOP headers that sever window.opener on provider login pages.
    return new Promise((resolve, reject) => {
      const channel = new BroadcastChannel(CHANNEL);
      const timeout = setTimeout(() => {
        channel.close();
        reject(new Error('Sign-in timed out'));
      }, 5 * 60_000);
      channel.onmessage = (e: MessageEvent<{ url?: unknown }>) => {
        if (typeof e.data?.url !== 'string') return;
        clearTimeout(timeout);
        channel.close();
        resolve({ callbackUrl: e.data.url, redirectUri });
      };
    });
  },

  async tokenRequest(url, form) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
    });
    return { status: res.status, body: await res.text() };
  },

  // The web build has no OS keychain; tokens live only for the browser session.
  async secureGet(key) {
    return sessionStorage.getItem(prefix(key));
  },
  async secureSet(key, value) {
    sessionStorage.setItem(prefix(key), value);
  },
  async secureDelete(key) {
    sessionStorage.removeItem(prefix(key));
  },

  async openExternal(url) {
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async notify(title, body) {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission === 'granted') new Notification(title, { body });
  },
};

/** Returns true when this page load is the OAuth popup returning to the app. */
export function handleOAuthCallback(): boolean {
  if (location.pathname !== CALLBACK_PATH) return false;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ url: location.href });
  channel.close();
  history.replaceState(null, '', '/');
  document.body.textContent = 'Signed in. You can close this window.';
  window.close();
  return true;
}
