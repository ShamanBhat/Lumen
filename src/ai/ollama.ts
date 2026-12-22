import { useUI } from '@/store/ui';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Only local Ollama servers: email content must never leave the device through this setting. */
export function isLoopback(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK.has(u.hostname);
  } catch {
    return false;
  }
}

function base(url: string) {
  if (!isLoopback(url)) throw new Error('Ollama must run on this computer (localhost or 127.0.0.1).');
  return url.replace(/\/+$/, '');
}

/** Splits a streamed NDJSON buffer into complete lines plus the unfinished remainder. */
export function splitLines(buf: string): { lines: string[]; rest: string } {
  const parts = buf.split('\n');
  const rest = parts.pop() ?? '';
  return { lines: parts.map((l) => l.trim()).filter(Boolean), rest };
}

const UNREACHABLE = "Can't reach Ollama. Make sure it's running and allows this app's origin (see Settings → AI).";

export async function listOllamaModels(url = useUI.getState().ollamaUrl): Promise<string[]> {
  let res: Response;
  try {
    res = await fetch(`${base(url)}/api/tags`, { signal: AbortSignal.timeout(4000) });
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Ollama must')) throw e;
    throw new Error(UNREACHABLE);
  }
  if (!res.ok) throw new Error(`Ollama error (${res.status})`);
  const json = (await res.json()) as { models?: { name: string }[] };
  return (json.models ?? []).map((m) => m.name);
}

export async function* streamOllama(system: string, user: string, maxTokens: number): AsyncGenerator<string> {
  const { ollamaUrl, ollamaModel } = useUI.getState();
  const url = `${base(ollamaUrl)}/api/chat`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        stream: true,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        options: { num_predict: maxTokens, num_ctx: 8192, temperature: 0.4 },
      }),
    });
  } catch {
    useUI.getState().setOllama({ ok: false });
    throw new Error(UNREACHABLE);
  }
  if (!res.ok || !res.body) {
    let msg = `Ollama error (${res.status})`;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const { lines, rest } = splitLines(buf + value);
    buf = rest;
    for (const line of lines) {
      const json = JSON.parse(line) as { message?: { content?: string }; error?: string };
      if (json.error) throw new Error(json.error);
      if (json.message?.content) yield json.message.content;
    }
  }
}
