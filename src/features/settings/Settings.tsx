import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, Keyboard, Monitor, Moon, Palette, Plus, Sparkles, Sun, TriangleAlert, Users, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { addAccount, reconnectAccount, removeAccount } from '@/auth/accounts';
import { providerConfigured } from '@/auth/config';
import { setApiKey } from '@/ai/anthropic';
import { Button, Kbd, Spinner, modKey } from '@/components/ui';
import { useAccounts } from '@/hooks/data';
import type { Account, ProviderKind } from '@/lib/types';
import { cn, errorMessage } from '@/lib/utils';
import { isTauri } from '@/platform';
import { toast, useUI, type SettingsTab, type Theme } from '@/store/ui';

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
                  <Button
                    onClick={() => reconnectAccount(a).catch((e) => toast(errorMessage(e), { tone: 'error' }))}
                  >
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

function AppearanceTab() {
  const { theme, setTheme } = useUI(useShallow((s) => ({ theme: s.theme, setTheme: s.setTheme })));
  const options: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];
  return (
    <Section title="Theme">
      <div className="grid grid-cols-3 gap-3">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => setTheme(o.id)}
            className={cn(
              'flex flex-col items-center gap-2 rounded-xl border px-4 py-5 text-[13px] transition-all',
              theme === o.id ? 'border-accent bg-accent/5 text-fg ring-2 ring-accent/30' : 'border-border text-muted hover:bg-hover',
            )}
          >
            <o.icon className="h-5 w-5" />
            {o.label}
          </button>
        ))}
      </div>
    </Section>
  );
}

function AiTab() {
  const { hasKey, model, setModel } = useUI(
    useShallow((s) => ({ hasKey: s.hasAiKey, model: s.aiModel, setModel: s.setAiModel })),
  );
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
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  [`${modKey}K`, 'Command menu'],
  ['C', 'Compose'],
  ['J / K', 'Next / previous conversation'],
  ['E', 'Archive'],
  ['#', 'Delete'],
  ['S', 'Star / unstar'],
  ['U', 'Mark read / unread'],
  ['R', 'Reply'],
  ['A', 'Reply all'],
  ['F', 'Forward'],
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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex h-[600px] max-h-[calc(100vh-4rem)] w-[820px] max-w-[calc(100vw-4rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-border bg-elevated shadow-2xl outline-none">
          <nav className="w-52 shrink-0 space-y-px border-r border-border bg-sidebar p-3">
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
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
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
