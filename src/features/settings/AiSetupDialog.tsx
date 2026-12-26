import * as Dialog from '@radix-ui/react-dialog';
import { Check, Cpu, KeyRound, Server, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AI_NAMES } from '@/ai';
import { isLoopback, listOllamaModels } from '@/ai/ollama';
import { LOCAL_MODELS, loadLocal, refreshLocalStatus, supportsWebGPU } from '@/ai/webllm';
import { Button, Spinner } from '@/components/ui';
import { cn, errorMessage } from '@/lib/utils';
import { toast, useAiReady, useUI } from '@/store/ui';

const field =
  'h-9 rounded-lg border border-border bg-bg px-3 text-[13px] outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-60';

/** Pick, download and load an in-browser (WebGPU) model. */
export function LocalModelPanel() {
  const localModel = useUI((s) => s.localModel);
  const setLocalModel = useUI((s) => s.setLocalModel);
  const setAiProvider = useUI((s) => s.setAiProvider);
  const { status, progress, text } = useUI((s) => s.localAi);
  const gpu = supportsWebGPU();
  const busy = status === 'loading';
  const current = LOCAL_MODELS.find((m) => m.id === localModel) ?? LOCAL_MODELS[0];

  useEffect(() => {
    if (status === 'none' || status === 'cached') void refreshLocalStatus();
  }, [localModel]);

  const start = () => {
    setAiProvider('local');
    loadLocal().catch(() => undefined);
  };

  if (!gpu) {
    return (
      <p className="flex items-start gap-2 text-[12.5px] text-muted">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
        This browser doesn't support WebGPU, which on-device AI needs. Try a recent Chrome, Edge or Safari, or use Ollama.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-1.5">
        {LOCAL_MODELS.map((m) => (
          <label
            key={m.id}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-[13px] transition-colors',
              localModel === m.id ? 'border-accent bg-accent/5' : 'border-border hover:bg-hover',
              busy && 'pointer-events-none opacity-60',
            )}
          >
            <input
              type="radio"
              name="local-model"
              className="accent-[var(--accent)]"
              checked={localModel === m.id}
              onChange={() => setLocalModel(m.id)}
            />
            <span className="font-medium">{m.name}</span>
            <span className="text-subtle">{m.blurb}</span>
            <span className="ml-auto text-[12px] text-subtle">{m.size}</span>
          </label>
        ))}
      </div>
      {busy ? (
        <div className="space-y-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-hover">
            <div
              className="h-full rounded-full bg-accent transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <p className="truncate text-[12px] text-subtle">{text || 'Loading…'}</p>
        </div>
      ) : status === 'ready' ? (
        <p className="flex items-center gap-2 text-[13px]">
          <Check className="h-4 w-4 text-emerald-500" /> {current.name} is loaded and runs entirely on this device.
        </p>
      ) : (
        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={start}>
            <Cpu />
            {status === 'cached' ? 'Load model' : status === 'error' ? 'Try again' : `Download (${current.size})`}
          </Button>
          <span className="text-[12px] text-subtle">
            {status === 'cached' ? 'Already downloaded.' : 'Downloaded once, then cached by your browser.'}
          </span>
        </div>
      )}
      {status === 'error' && <p className="text-[12px] text-danger">{text}</p>}
    </div>
  );
}

/** Connect to a local Ollama server and pick one of its models. */
export function OllamaPanel({ onConnected }: { onConnected?: () => void }) {
  const ollamaUrl = useUI((s) => s.ollamaUrl);
  const ollamaModel = useUI((s) => s.ollamaModel);
  const ollamaOk = useUI((s) => s.ollamaOk);
  const setOllama = useUI((s) => s.setOllama);
  const setAiProvider = useUI((s) => s.setAiProvider);
  const [url, setUrl] = useState(ollamaUrl);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = isLoopback(url);

  const connect = async (quiet = false) => {
    if (!valid) return;
    setBusy(true);
    setError('');
    try {
      const names = await listOllamaModels(url);
      setModels(names);
      if (!names.length) throw new Error('Ollama has no models yet. Run "ollama pull llama3.2" first.');
      const model = names.includes(ollamaModel) ? ollamaModel : names[0];
      setOllama({ url, model, ok: true });
      if (!quiet) {
        setAiProvider('ollama');
        onConnected?.();
      }
    } catch (e) {
      setOllama({ ok: false });
      if (!quiet) setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void connect(true);
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void connect()}
          placeholder="http://localhost:11434"
          spellCheck={false}
          className={cn(field, 'flex-1 font-mono text-[12.5px]', !valid && 'border-danger')}
        />
        <Button variant="secondary" className="h-9" disabled={!valid || busy} onClick={() => void connect()}>
          {busy ? <Spinner /> : <Server />}
          {ollamaOk && url === ollamaUrl ? 'Reconnect' : 'Connect'}
        </Button>
      </div>
      {!valid && (
        <p className="text-[12px] text-danger">
          Use a local address (localhost or 127.0.0.1) so your mail stays on this computer.
        </p>
      )}
      {ollamaOk && models.length > 0 && (
        <div className="flex items-center gap-2 text-[13px]">
          <Check className="h-4 w-4 text-emerald-500" /> Connected. Model
          <select
            value={ollamaModel}
            onChange={(e) => setOllama({ model: e.target.value })}
            className={cn(field, 'h-8 font-mono text-[12px]')}
          >
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      )}
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <p className="text-[12px] text-subtle">
        Install Ollama from ollama.com and pull a model. If connecting fails, allow this app by setting{' '}
        <code className="rounded bg-hover px-1 font-mono">OLLAMA_ORIGINS={location.origin}</code> and restarting Ollama.
      </p>
    </div>
  );
}

function Option({ icon, title, hint, children }: { icon: ReactNode; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent [&_svg]:h-4 [&_svg]:w-4">
          {icon}
        </span>
        <div>
          <h3 className="text-[13.5px] font-semibold">{title}</h3>
          <p className="text-[12.5px] text-muted">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Shown on first AI use when no provider is ready (opened by `ensureAi`). */
export function AiSetupDialog() {
  const open = useUI((s) => s.aiSetupOpen);
  const setOpen = useUI((s) => s.setAiSetupOpen);
  const provider = useUI((s) => s.aiProvider);
  const localStatus = useUI((s) => s.localAi.status);
  const ready = useAiReady();
  const done = provider === 'local' ? localStatus === 'ready' : ready;

  useEffect(() => {
    if (!open || !done) return;
    setOpen(false);
    toast(`${AI_NAMES[provider].replace(/^./, (c) => c.toUpperCase())} is ready. Try that again.`);
  }, [open, done]);

  const pickClaude = () => {
    setOpen(false);
    useUI.getState().setAiProvider('claude');
    useUI.getState().openSettings('ai');
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-overlay fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content className="anim-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100vh-2rem)] w-[560px] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[var(--glass-border)] bg-elevated p-6 shadow-2xl outline-none backdrop-blur-2xl">
          <Dialog.Title className="text-[15px] font-semibold">Set up AI</Dialog.Title>
          <Dialog.Description className="mt-1 text-[13px] text-muted">
            Pick how Lumen runs summaries, replies and sorting. The first two keep your email on this computer.
          </Dialog.Description>
          <div className="mt-5 space-y-3">
            <Option
              icon={<Cpu />}
              title="On this device"
              hint="A small model runs in Lumen itself. No account or install needed."
            >
              <LocalModelPanel />
            </Option>
            <Option icon={<Server />} title="Ollama" hint="Use a model from the Ollama app running on this computer.">
              <OllamaPanel />
            </Option>
            <Option
              icon={<KeyRound />}
              title="Claude"
              hint="Best quality. Needs your own Anthropic API key; email is sent to Anthropic."
            >
              <Button variant="secondary" onClick={pickClaude}>
                Add API key
              </Button>
            </Option>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
