import { AuthRequiredError } from '@/auth/oauth';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export type TokenGetter = (force?: boolean) => Promise<string>;

export async function request<T>(getToken: TokenGetter, url: string, init: RequestInit = {}): Promise<T> {
  const run = async (force: boolean) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${await getToken(force)}`);
    return fetch(url, { ...init, headers });
  };
  let res = await run(false);
  if (res.status === 401) res = await run(true);
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: { message?: string } | string; error_description?: string };
      message = (typeof body.error === 'object' ? body.error.message : body.error_description ?? body.error) ?? message;
    } catch {
      /* body wasn't JSON */
    }
    throw new HttpError(res.status, message);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Errors worth retrying later (offline, throttled, server hiccup, or waiting on re-auth). */
export function isTransient(e: unknown): boolean {
  return (
    e instanceof TypeError ||
    e instanceof AuthRequiredError ||
    (e instanceof HttpError && (e.status === 429 || e.status >= 500))
  );
}
