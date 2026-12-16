import { cancel, onUrl, start } from '@fabianlars/tauri-plugin-oauth';
import { invoke } from '@tauri-apps/api/core';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { Platform } from './types';

const DONE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Lumen</title></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#fafafa;color:#222">
<div style="text-align:center"><h2 style="margin:0 0 8px">You're signed in</h2><p style="color:#666">You can close this tab and return to Lumen.</p></div></body></html>`;

export const tauriPlatform: Platform = {
  kind: 'tauri',

  // Same model as Apple Mail: system browser + loopback redirect, no embedded web view for credentials.
  async authorize({ buildUrl, loopbackHost }) {
    const port = await start({ response: DONE_PAGE });
    const redirectUri = `http://${loopbackHost}:${port}`;
    let unlisten: (() => void) | undefined;
    try {
      const callbackUrl = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Sign-in timed out')), 5 * 60_000);
        onUrl((url) => {
          clearTimeout(timer);
          resolve(url);
        })
          .then((u) => {
            unlisten = u;
            return openUrl(buildUrl(redirectUri));
          })
          .catch(reject);
      });
      return { callbackUrl, redirectUri };
    } finally {
      unlisten?.();
      await cancel(port).catch(() => undefined);
    }
  },

  tokenRequest: (url, form) => invoke<{ status: number; body: string }>('oauth_token', { url, form }),
  secureGet: (key) => invoke<string | null>('secure_get', { key }),
  secureSet: (key, value) => invoke<void>('secure_set', { key, value }),
  secureDelete: (key) => invoke<void>('secure_delete', { key }),
  openExternal: (url) => openUrl(url),

  async notify(title, body) {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === 'granted';
    if (granted) sendNotification({ title, body });
  },
};
