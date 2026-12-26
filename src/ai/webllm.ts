import type { MLCEngineInterface } from '@mlc-ai/web-llm';
import { useUI } from '@/store/ui';

export const LOCAL_MODELS = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', name: 'Qwen 2.5 1.5B', size: '~1 GB', blurb: 'Balanced (recommended)' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', name: 'Llama 3.2 1B', size: '~0.8 GB', blurb: 'Smallest and fastest' },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', name: 'Qwen 2.5 3B', size: '~2 GB', blurb: 'Better answers, needs a stronger GPU' },
] as const;

export const supportsWebGPU = () => typeof navigator !== 'undefined' && 'gpu' in navigator;

let engine: Promise<MLCEngineInterface> | null = null;
let engineModel = '';
let worker: Worker | null = null;
// WebLLM runs one generation at a time.
let lock: Promise<void> = Promise.resolve();

const setStatus = (status: 'none' | 'cached' | 'loading' | 'ready' | 'error', progress = 0, text = '') =>
  useUI.getState().setLocalAi({ status, progress, text });

export async function isLocalCached(model = useUI.getState().localModel): Promise<boolean> {
  if (!supportsWebGPU()) return false;
  const { hasModelInCache } = await import('@mlc-ai/web-llm');
  return hasModelInCache(model);
}

/** Refreshes `localAi.status` for the selected model without loading it. */
export async function refreshLocalStatus() {
  const model = useUI.getState().localModel;
  if (engine && engineModel === model) return;
  setStatus((await isLocalCached(model).catch(() => false)) ? 'cached' : 'none');
}

/** Downloads (first time) and loads the selected model into a worker. */
export function loadLocal(): Promise<MLCEngineInterface> {
  const model = useUI.getState().localModel;
  if (engine && engineModel === model) return engine;
  worker?.terminate();
  engineModel = model;
  setStatus('loading', 0, 'Starting…');
  const pending = (async () => {
    if (!supportsWebGPU()) throw new Error('On-device AI needs WebGPU, which this browser doesn’t support.');
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
    worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), { type: 'module' });
    return CreateWebWorkerMLCEngine(worker, model, {
      initProgressCallback: (r) => setStatus('loading', r.progress, r.text),
    });
  })();
  engine = pending;
  pending.then(
    () => engine === pending && setStatus('ready', 1),
    (e: unknown) => {
      if (engine !== pending) return;
      engine = null;
      worker?.terminate();
      worker = null;
      setStatus('error', 0, e instanceof Error ? e.message : String(e));
    },
  );
  return pending;
}

export async function* streamLocal(system: string, user: string, maxTokens: number): AsyncGenerator<string> {
  const eng = await loadLocal();
  const prev = lock;
  let release!: () => void;
  lock = new Promise((r) => (release = r));
  await prev;
  try {
    const chunks = await eng.chat.completions.create({
      stream: true,
      max_tokens: maxTokens,
      temperature: 0.4,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });
    for await (const c of chunks) {
      const text = c.choices[0]?.delta?.content;
      if (text) yield text;
    }
  } finally {
    release();
  }
}
