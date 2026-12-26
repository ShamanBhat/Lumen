import * as Dialog from '@radix-ui/react-dialog';
import {
  Check,
  Cpu,
  KeyRound,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  Plus,
  Server,
  Sparkles,
  Sun,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { addAccount, reconnectAccount, removeAccount } from '@/auth/accounts';
import { providerConfigured } from '@/auth/config';
import { setApiKey } from '@/ai/anthropic';
import { Button, Kbd, Spinner, modKey } from '@/components/ui';
import { LocalModelPanel, OllamaPanel } from './AiSetupDialog';
import { useAccounts, useSky } from '@/hooks/data';
import type { Sky } from '@/lib/sun';
import type { Account, ProviderKind } from '@/lib/types';
import { ACCENTS, isHexColor, PALETTES, readableOn, type PaletteId } from '@/lib/themes';
import { LAYOUTS } from '@/lib/layouts';
import { cn, errorMessage } from '@/lib/utils';
import { isTauri } from '@/platform';
import { toast, useUI, type AiProvider, type Density, type Layout, type SettingsTab, type Theme } from '@/store/ui';

const TABS: { id: SettingsTab; label: string; icon: typeof Users }[] = [
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'ai', label: 'AI', icon: Sparkles },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function ProviderButtons({ onAdded }: { onAdded?: (a: Account) => void }) {
  const [busy, setBusy] = useState<ProviderKind | null>(null);
  const connect = async (p: ProviderKind) => {
    setBusy(p);
    try {
      const account = await addAccount(p);
      toast(`Connected ${account.email}`);
      onAdded?.(account);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const providers: { id: ProviderKind; label: string; logo: ReactNode }[] = [
    { id: 'gmail', label: 'Continue with Google', logo: <GoogleLogo /> },
    { id: 'outlook', label: 'Continue with Microsoft', logo: <MicrosoftLogo /> },
  ];
  return (
    <div className="flex flex-col gap-2">
      {providers.map((p) => (
        <Button
          key={p.id}
          className="h-10 justify-start gap-3 px-4 text-[13.5px]"
          disabled={!!busy || !providerConfigured(p.id)}
          title={providerConfigured(p.id) ? undefined : 'Client ID missing from .env'}
          onClick={() => void connect(p.id)}
        >
          {busy === p.id ? <Spinner /> : p.logo}
          {p.label}
          {!providerConfigured(p.id) && <span className="ml-auto text-xs text-subtle">Not configured</span>}
        </Button>
      ))}
    </div>
  );
}

function AccountsTab() {
  const accounts = useAccounts() ?? [];
  const reauth = useUI((s) => s.reauth);
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div className="space-y-8">
      <Section
        title="Accounts"
        description={
          isTauri
            ? 'Sign-in happens in your browser. Refresh tokens are stored in your system keychain and never leave this device.'
            : 'Sign-in tokens are kept only for this browser session. Use the desktop app to stay signed in.'
        }
      >
        <div className="divide-y divide-border rounded-xl border border-border">
          {accounts.length === 0 && <p className="px-4 py-3 text-[13px] text-subtle">No accounts yet.</p>}
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-hover">
                {a.provider === 'gmail' ? <GoogleLogo /> : <MicrosoftLogo />}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium">{a.name}</div>
                <div className="truncate text-xs text-subtle">{a.email}</div>
              </div>
              <div className="ml-auto flex gap-2">
                {reauth[a.id] && (
                  <Button onClick={() => reconnectAccount(a).catch((e) => toast(errorMessage(e), { tone: 'error' }))}>
                    <TriangleAlert className="text-amber-500" /> Reconnect
                  </Button>
                )}
                {confirming === a.id ? (
                  <Button
                    variant="danger"
                    onClick={() => {
                      setConfirming(null);
                      void removeAccount(a);
                    }}
                  >
                    Confirm remove
                  </Button>
                ) : (
                  <Button variant="ghost" onClick={() => setConfirming(a.id)}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Add account">
        <div className="max-w-xs">
          <ProviderButtons />
        </div>
      </Section>
    </div>
  );
}

function ThemeHalf({
  palette,
  mode,
  sky,
  full,
}: {
  palette: PaletteId;
  mode: 'light' | 'dark';
  sky: Sky | null;
  full?: boolean;
}) {
  const daylight = palette === 'daylight' && sky;
  return (
    <div
      data-palette={palette}
      data-mode={mode}
      data-sky={daylight ? sky.phase : undefined}
      className="absolute inset-0 flex gap-1.5 p-2 text-fg"
      style={{
        background: 'var(--wallpaper)',
        clipPath: mode === 'dark' && !full ? 'polygon(100% 0, 100% 100%, 0 100%)' : undefined,
      }}
    >
      {daylight && (
        <span
          className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${6 + sky.progress * 88}%`,
            top: `${88 - Math.sin(Math.PI * sky.progress) * 70}%`,
            background: sky.body === 'sun' ? '#fff3c4' : '#ecebfa',
            boxShadow: sky.body === 'sun' ? '0 0 10px 4px rgb(255 190 90 / 0.6)' : '0 0 8px 2px rgb(210 215 255 / 0.5)',
          }}
        />
      )}
      <div className="flex w-[22%] flex-col gap-1 pt-1">
        <span className="h-1.5 w-3/4 rounded-full bg-[var(--subtle)]" />
        <span className="h-1.5 w-full rounded-full bg-[var(--selected)]" />
        <span className="h-1.5 w-2/3 rounded-full bg-[var(--hover)]" />
      </div>
      <div className="flex flex-1 gap-1 rounded-md border border-[var(--glass-border)] bg-[var(--bg)] p-1.5">
        {[0, 1, 2].map((col) => (
          <div key={col} className="flex flex-1 flex-col gap-1 rounded bg-[var(--column)] p-1">
            <span className="h-3.5 rounded-sm bg-[var(--elevated)]" />
            {col !== 1 && <span className="h-3.5 rounded-sm bg-[var(--elevated)]" />}
          </div>
        ))}
      </div>
      <span className="absolute bottom-2 right-2 h-2.5 w-6 rounded-full bg-[var(--accent)]" />
    </div>
  );
}

function LayoutPreview({ id }: { id: Layout }) {
  const card = 'rounded-[3px] bg-[var(--elevated)]';
  const line = 'h-1 rounded-full bg-[var(--subtle)]';
  return (
    <div className="absolute inset-0 flex gap-1.5 p-2" style={{ background: 'var(--wallpaper)' }}>
      <div className="flex w-[16%] flex-col gap-1 pt-1">
        <span className={cn(line, 'w-3/4')} />
        <span className="h-1 rounded-full bg-[var(--selected)]" />
        <span className={cn(line, 'w-2/3 opacity-60')} />
      </div>
      <div className="flex flex-1 gap-1 rounded-md border border-[var(--glass-border)] bg-[var(--bg)] p-1.5">
        {id === 'board' &&
          [3, 2, 1, 2].map((n, i) => (
            <div key={i} className="flex flex-1 flex-col gap-1 rounded bg-[var(--column)] p-0.5">
              {Array.from({ length: n }, (_, j) => (
                <span key={j} className={cn(card, 'h-3')} />
              ))}
            </div>
          ))}
        {id === 'classic' && (
          <>
            <div className="flex w-2/5 flex-col gap-1">
              {[0, 1, 2, 3].map((j) => (
                <span key={j} className={cn(card, 'h-2.5', j === 1 && 'bg-[var(--selected)]')} />
              ))}
            </div>
            <div className={cn(card, 'flex flex-1 flex-col gap-1 p-1')}>
              <span className={cn(line, 'w-2/3')} />
              <span className={cn(line, 'w-full opacity-50')} />
              <span className={cn(line, 'w-5/6 opacity-50')} />
            </div>
          </>
        )}
        {id === 'focus' && (
          <div className="flex flex-1 flex-col items-center gap-1">
            <div className={cn(card, 'flex w-3/4 flex-1 flex-col gap-1 p-1 shadow')}>
              <span className={cn(line, 'w-1/2')} />
              <span className={cn(line, 'w-full opacity-50')} />
              <span className={cn(line, 'w-4/5 opacity-50')} />
            </div>
            <div className="flex gap-0.5">
              {[0, 1, 2, 3].map((j) => (
                <span key={j} className={cn(card, 'h-1.5 w-2.5', j === 0 && 'bg-[var(--accent)]')} />
              ))}
            </div>
          </div>
        )}
        {id === 'chat' && (
          <>
            <div className="flex w-1/3 flex-col gap-1">
              {[0, 1, 2].map((j) => (
                <div key={j} className="flex items-center gap-0.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--subtle)]" />
                  <span className={cn(line, 'flex-1')} />
                </div>
              ))}
            </div>
            <div className="flex flex-1 flex-col justify-end gap-1">
              <span className={cn(card, 'h-2 w-3/5 rounded-full')} />
              <span className="h-2 w-1/2 self-end rounded-full bg-[var(--accent)]" />
              <span className={cn(card, 'h-2 w-2/5 rounded-full')} />
            </div>
          </>
        )}
        {id === 'brief' && (
          <div className="flex flex-1 flex-col gap-1">
            <span className="h-1.5 w-1/2 rounded-full bg-[var(--fg)] opacity-70" />
            <span className="h-2.5 rounded bg-[var(--selected)]" />
            <div className="grid flex-1 grid-cols-2 gap-1">
              {[0, 1, 2, 3].map((j) => (
                <span key={j} className="rounded bg-[var(--column)]" />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AppearanceTab() {
  const { theme, setTheme, palette, setPalette, accent, setAccent, homeLayout, setHomeLayout, density, setDensity } = useUI(
    useShallow((s) => ({
      theme: s.theme,
      setTheme: s.setTheme,
      palette: s.palette,
      setPalette: s.setPalette,
      accent: s.accent,
      setAccent: s.setAccent,
      homeLayout: s.homeLayout,
      setHomeLayout: s.setHomeLayout,
      density: s.density,
      setDensity: s.setDensity,
    })),
  );
  const sky = useSky(true);
  const densities: { id: Density; label: string }[] = [
    { id: 'compact', label: 'Compact' },
    { id: 'comfortable', label: 'Comfortable' },
    { id: 'roomy', label: 'Roomy' },
  ];
  const modes: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];
  const custom = accent && isHexColor(accent) ? accent : null;
  const dynamic = PALETTES.find((p) => p.id === palette)?.dynamic;
  const swatch =
    'grid h-8 w-8 place-items-center rounded-full ring-offset-2 ring-offset-[var(--elevated)] transition-transform hover:scale-110 active:scale-95';
  const themeCard = (p: (typeof PALETTES)[number]) => (
    <button key={p.id} onClick={() => setPalette(p.id)} className="group text-left">
      <div
        className={cn(
          'relative aspect-[16/10] overflow-hidden rounded-xl border transition-all group-hover:-translate-y-0.5 group-hover:shadow-md group-active:translate-y-0 group-active:scale-[0.98]',
          palette === p.id ? 'border-accent ring-2 ring-accent/40' : 'border-border',
        )}
      >
        {p.dynamic ? (
          <ThemeHalf palette={p.id} mode={sky?.body === 'moon' ? 'dark' : 'light'} sky={sky} full />
        ) : (
          <>
            <ThemeHalf palette={p.id} mode="light" sky={sky} />
            <ThemeHalf palette={p.id} mode="dark" sky={sky} />
          </>
        )}
        {palette === p.id && (
          <span className="absolute left-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-fg shadow">
            <Check className="h-3 w-3" />
          </span>
        )}
      </div>
      <div className="mt-2 text-[13px] font-medium">{p.name}</div>
      <div className="text-[11.5px] text-subtle">{p.blurb}</div>
    </button>
  );

  return (
    <div className="space-y-8">
      <Section title="Layout" description="How your mail is arranged. Press V to jump between this layout and Classic.">
        <div className="grid grid-cols-3 gap-3">
          {LAYOUTS.map((l) => (
            <button key={l.id} onClick={() => setHomeLayout(l.id)} className="group text-left">
              <div
                className={cn(
                  'relative aspect-[16/10] overflow-hidden rounded-xl border transition-all group-hover:-translate-y-0.5 group-hover:shadow-md group-active:translate-y-0 group-active:scale-[0.98]',
                  homeLayout === l.id ? 'border-accent ring-2 ring-accent/40' : 'border-border',
                )}
              >
                <LayoutPreview id={l.id} />
                {homeLayout === l.id && (
                  <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-fg shadow">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[13px] font-medium">
                <l.icon className="h-3.5 w-3.5 text-subtle" />
                {l.name}
              </div>
              <div className="text-[11.5px] text-subtle">{l.blurb}</div>
            </button>
          ))}
        </div>
      </Section>

      <Section
        title="Mode"
        description={
          dynamic ? 'Your current theme picks light or dark by itself. This setting applies to the other themes.' : undefined
        }
      >
        <div
          className={cn('inline-flex rounded-xl border border-border bg-hover p-1 transition-opacity', dynamic && 'opacity-60')}
        >
          {modes.map((m) => (
            <button
              key={m.id}
              onClick={() => setTheme(m.id)}
              className={cn(
                'flex h-8 items-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-all active:scale-[0.98]',
                theme === m.id ? 'bg-elevated text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              <m.icon className="h-4 w-4" />
              {m.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Theme" description="Every theme has a light and a dark version.">
        <div className="grid grid-cols-3 gap-3">{PALETTES.filter((p) => !p.dynamic).map(themeCard)}</div>
      </Section>

      <Section
        title="Dynamic themes"
        description="Change through the day on their own and switch between light and dark for you."
      >
        <div className="grid grid-cols-3 gap-3">{PALETTES.filter((p) => p.dynamic).map(themeCard)}</div>
      </Section>

      <Section title="Accent color" description="Used for buttons, selection and highlights.">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setAccent(null)}
            className={cn(
              'h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors',
              accent === null ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:bg-hover',
            )}
          >
            Theme default
          </button>
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              title={a.name}
              aria-label={a.name}
              onClick={() => setAccent(a.id)}
              className={cn(swatch, accent === a.id && 'ring-2 ring-fg/60')}
              style={{ background: a.swatch }}
            >
              {accent === a.id && <Check className="h-3.5 w-3.5 text-white" />}
            </button>
          ))}
          <label
            title="Custom color"
            className={cn(swatch, 'relative cursor-pointer overflow-hidden border border-border', custom && 'ring-2 ring-fg/60')}
            style={{ background: custom ?? 'conic-gradient(#ff5f6d, #ffc371, #47e891, #3fa7ff, #b06bff, #ff5f6d)' }}
          >
            {custom ? (
              <Check className="h-3.5 w-3.5" style={{ color: readableOn(custom) }} />
            ) : (
              <Plus className="h-3.5 w-3.5 text-white" />
            )}
            <input
              type="color"
              value={custom ?? '#6b4dff'}
              onChange={(e) => setAccent(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>
      </Section>

      <Section title="Density" description="How much room each conversation gets in lists and on the board.">
        <div className="inline-flex rounded-xl border border-border bg-hover p-1">
          {densities.map((d) => (
            <button
              key={d.id}
              onClick={() => setDensity(d.id)}
              className={cn(
                'flex h-8 items-center rounded-lg px-4 text-[13px] font-medium transition-all active:scale-[0.98]',
                density === d.id ? 'bg-elevated text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              {d.label}
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

function AiTab() {
  const { hasKey, model, setModel, provider, setProvider } = useUI(
    useShallow((s) => ({
      hasKey: s.hasAiKey,
      model: s.aiModel,
      setModel: s.setAiModel,
      provider: s.aiProvider,
      setProvider: s.setAiProvider,
    })),
  );
  const providers: { id: AiProvider; label: string; icon: typeof Users }[] = [
    { id: 'local', label: 'On this device', icon: Cpu },
    { id: 'ollama', label: 'Ollama', icon: Server },
    { id: 'claude', label: 'Claude', icon: KeyRound },
  ];
  const [key, setKey] = useState('');
  const save = async () => {
    const trimmed = key.trim();
    if (!trimmed.startsWith('sk-ant-')) return toast('That doesn’t look like an Anthropic API key', { tone: 'error' });
    await setApiKey(trimmed);
    setKey('');
    toast('API key saved');
  };
  return (
    <div className="space-y-8">
      <Section
        title="Provider"
        description="Runs summaries, suggested replies, writing help, auto-sort and the daily brief. Local options keep your email on this computer."
      >
        <div className="inline-flex rounded-xl border border-border bg-hover p-1">
          {providers.map((p) => (
            <button
              key={p.id}
              onClick={() => setProvider(p.id)}
              className={cn(
                'flex h-8 items-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-all active:scale-[0.98]',
                provider === p.id ? 'bg-elevated text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              <p.icon className="h-4 w-4" />
              {p.label}
            </button>
          ))}
        </div>
      </Section>
      {provider === 'local' && (
        <Section
          title="On-device model"
          description="Runs in Lumen on your graphics card (WebGPU). Nothing is sent anywhere; answers are simpler than Claude's."
        >
          <LocalModelPanel />
        </Section>
      )}
      {provider === 'ollama' && (
        <Section title="Ollama" description="Uses a model from the Ollama app on this computer.">
          <OllamaPanel />
        </Section>
      )}
      {provider === 'claude' && (
        <>
          <Section
            title="Anthropic API key"
            description={`Bring your own key. It's stored ${isTauri ? 'in your system keychain' : 'for this browser session only'} and sent only to api.anthropic.com.`}
          >
            {hasKey ? (
              <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-[13px]">
                <KeyRound className="h-4 w-4 text-emerald-500" />
                Key saved
                <Button variant="ghost" className="ml-auto" onClick={() => void setApiKey(null)}>
                  Remove
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="password"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void save()}
                  placeholder="sk-ant-…"
                  autoComplete="off"
                  className="h-9 flex-1 rounded-lg border border-border bg-bg px-3 text-[13px] outline-none focus:ring-2 focus:ring-accent/40"
                />
                <Button variant="primary" className="h-9" onClick={() => void save()}>
                  Save
                </Button>
              </div>
            )}
          </Section>
          <Section title="Model" description="Used for summaries, smart replies and writing help.">
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="h-9 w-full max-w-xs rounded-lg border border-border bg-bg px-3 font-mono text-[12.5px] outline-none focus:ring-2 focus:ring-accent/40"
            />
          </Section>
        </>
      )}
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  [`${modKey}K`, 'Command menu'],
  ['C', 'Compose'],
  ['K / J', 'Next / previous conversation'],
  ['→ / ←', 'Next / previous card in Focus'],
  ['E', 'Archive (in Trash: move to Inbox)'],
  ['Delete / #', 'Delete (in Trash: delete forever)'],
  ['S', 'Star / unstar'],
  ['U', 'Mark read / unread'],
  ['R', 'Reply'],
  ['A', 'Reply all'],
  ['F', 'Forward'],
  ['X', 'Select / deselect conversation'],
  [`${modKey}A`, 'Select all'],
  ['L', 'Label'],
  ['M', 'Move to folder'],
  [`${modKey}\\`, 'Collapse / expand sidebar'],
  ['/', 'Search'],
  ['G then I', 'Go to inbox'],
  ['G then S', 'Go to starred'],
  [`${modKey}Enter`, 'Send message'],
  ['Esc', 'Close / deselect'],
];

function ShortcutsTab() {
  return (
    <Section title="Keyboard shortcuts">
      <div className="divide-y divide-border rounded-xl border border-border">
        {SHORTCUTS.map(([keys, label]) => (
          <div key={label} className="flex items-center px-4 py-2 text-[13px]">
            {label}
            <span className="ml-auto">
              <Kbd>{keys}</Kbd>
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function Settings() {
  const { open, setOpen, tab, setTab } = useUI(
    useShallow((s) => ({ open: s.settingsOpen, setOpen: s.setSettingsOpen, tab: s.settingsTab, setTab: s.setSettingsTab })),
  );
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-overlay fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content className="anim-dialog fixed left-1/2 top-1/2 z-50 flex h-[600px] max-h-[calc(100vh-4rem)] w-[820px] max-w-[calc(100vw-4rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-elevated shadow-2xl outline-none backdrop-blur-2xl">
          <nav className="w-52 shrink-0 space-y-px border-r border-border bg-hover p-3">
            <Dialog.Title className="px-2 pb-3 pt-1 text-xs font-medium text-subtle">Settings</Dialog.Title>
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13.5px]',
                  tab === t.id ? 'bg-selected font-medium text-fg' : 'text-muted hover:bg-hover',
                )}
              >
                <t.icon className="h-4 w-4" />
                {t.label}
              </button>
            ))}
          </nav>
          <div className="relative flex-1 overflow-y-auto p-8">
            <Dialog.Close
              aria-label="Close"
              className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
            <Dialog.Description className="sr-only">Configure accounts, appearance, AI and shortcuts</Dialog.Description>
            {tab === 'accounts' && <AccountsTab />}
            {tab === 'appearance' && <AppearanceTab />}
            {tab === 'ai' && <AiTab />}
            {tab === 'shortcuts' && <ShortcutsTab />}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 23 23" className="h-4 w-4" aria-hidden>
      <path fill="#f35325" d="M1 1h10v10H1z" />
      <path fill="#81bc06" d="M12 1h10v10H12z" />
      <path fill="#05a6f0" d="M1 12h10v10H1z" />
      <path fill="#ffba08" d="M12 12h10v10H12z" />
    </svg>
  );
}
