export interface AuthorizeOptions {
  buildUrl: (redirectUri: string) => string;
  /** Host for desktop loopback redirects (Google requires 127.0.0.1, Microsoft requires localhost). */
  loopbackHost: 'localhost' | '127.0.0.1';
}

export interface Platform {
  kind: 'web' | 'tauri';
  authorize(opts: AuthorizeOptions): Promise<{ callbackUrl: string; redirectUri: string }>;
  tokenRequest(url: string, form: Record<string, string>): Promise<{ status: number; body: string }>;
  secureGet(key: string): Promise<string | null>;
  secureSet(key: string, value: string): Promise<void>;
  secureDelete(key: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  notify(title: string, body: string): Promise<void>;
}
