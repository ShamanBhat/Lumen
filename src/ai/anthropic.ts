import { platform } from '@/platform';
import { useUI } from '@/store/ui';

const KEY = 'anthropic-api-key';
const API_URL = 'https://api.anthropic.com/v1/messages';

export const getApiKey = () => platform.secureGet(KEY);

export async function setApiKey(key: string | null) {
  if (key) await platform.secureSet(KEY, key);
  else await platform.secureDelete(KEY);
  useUI.getState().setHasAiKey(!!key);
}

export async function* streamAnthropic(system: string, user: string, maxTokens: number): AsyncGenerator<string> {
  const key = await getApiKey();
  if (!key) throw new Error('Add your Anthropic API key in Settings → AI.');
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      // BYOK: the user's own key, called directly from their device.
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: useUI.getState().aiModel,
      max_tokens: maxTokens,
      stream: true,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok || !res.body) {
    let msg = `Anthropic API error (${res.status})`;
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? msg;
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
    buf += value;
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const event = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = event
        .split('\n')
        .find((l) => l.startsWith('data:'))
        ?.slice(5)
        .trim();
      if (!data) continue;
      const json = JSON.parse(data) as {
        type: string;
        delta?: { type: string; text?: string };
        error?: { message?: string };
      };
      if (json.type === 'content_block_delta' && json.delta?.type === 'text_delta' && json.delta.text) {
        yield json.delta.text;
      } else if (json.type === 'error') {
        throw new Error(json.error?.message ?? 'AI request failed');
      }
    }
  }
}
