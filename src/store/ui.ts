import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Address, OutgoingAttachment, ReplyRef } from '@/lib/types';

export type View = { kind: 'inbox' } | { kind: 'unread' } | { kind: 'starred' } | { kind: 'folder'; folderId: string };
export type Theme = 'system' | 'light' | 'dark';
export type SettingsTab = 'accounts' | 'appearance' | 'ai' | 'shortcuts';
export type Filters = { unread: boolean; starred: boolean; attachments: boolean };

export interface Toast {
  id: string;
  message: string;
  tone: 'default' | 'error';
  action?: { label: string; run: () => void };
}

export interface ComposerState {
  key: string;
  accountId?: string;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  subject: string;
  html: string;
  quoteHtml?: string;
  attachments: OutgoingAttachment[];
  replyTo?: ReplyRef;
}

interface UIState {
  view: View;
  selectedThreadId: string | null;
  visibleIds: string[];
  query: string;
  searchResults: string[] | null;
  searching: boolean;
  filters: Filters;
  paletteOpen: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  composer: ComposerState | null;
  syncing: boolean;
  reauth: Record<string, true>;
  toasts: Toast[];
  theme: Theme;
  aiModel: string;
  hasAiKey: boolean;

  setView: (view: View) => void;
  select: (id: string | null) => void;
  setVisibleIds: (ids: string[]) => void;
  setQuery: (query: string) => void;
  setSearchResults: (ids: string[] | null) => void;
  setSearching: (searching: boolean) => void;
  toggleFilter: (key: keyof Filters) => void;
  setPaletteOpen: (open: boolean) => void;
  openSettings: (tab?: SettingsTab) => void;
  setSettingsOpen: (open: boolean) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  openComposer: (init?: Partial<Omit<ComposerState, 'key'>>) => void;
  closeComposer: () => void;
  setSyncing: (syncing: boolean) => void;
  markReauth: (accountId: string, needed: boolean) => void;
  toast: (message: string, opts?: { tone?: Toast['tone']; action?: Toast['action'] }) => void;
  dismissToast: (id: string) => void;
  setTheme: (theme: Theme) => void;
  setAiModel: (model: string) => void;
  setHasAiKey: (has: boolean) => void;
}

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      view: { kind: 'inbox' },
      selectedThreadId: null,
      visibleIds: [],
      query: '',
      searchResults: null,
      searching: false,
      filters: { unread: false, starred: false, attachments: false },
      paletteOpen: false,
      settingsOpen: false,
      settingsTab: 'accounts',
      composer: null,
      syncing: false,
      reauth: {},
      toasts: [],
      theme: 'system',
      aiModel: 'claude-sonnet-4-5',
      hasAiKey: false,

      setView: (view) => set({ view, selectedThreadId: null, query: '', searchResults: null }),
      select: (selectedThreadId) => set({ selectedThreadId }),
      setVisibleIds: (visibleIds) => set({ visibleIds }),
      setQuery: (query) => set(query ? { query } : { query, searchResults: null }),
      setSearchResults: (searchResults) => set({ searchResults }),
      setSearching: (searching) => set({ searching }),
      toggleFilter: (key) => set((s) => ({ filters: { ...s.filters, [key]: !s.filters[key] } })),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      openSettings: (settingsTab = 'accounts') => set({ settingsOpen: true, settingsTab }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setSettingsTab: (settingsTab) => set({ settingsTab }),
      openComposer: (init = {}) =>
        set({
          composer: { key: crypto.randomUUID(), to: [], cc: [], bcc: [], subject: '', html: '', attachments: [], ...init },
        }),
      closeComposer: () => set({ composer: null }),
      setSyncing: (syncing) => set({ syncing }),
      markReauth: (accountId, needed) =>
        set((s) => {
          const reauth = { ...s.reauth };
          if (needed) reauth[accountId] = true;
          else delete reauth[accountId];
          return { reauth };
        }),
      toast: (message, opts = {}) => {
        const id = crypto.randomUUID();
        set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone: opts.tone ?? 'default', action: opts.action }] }));
        setTimeout(() => get().dismissToast(id), opts.action ? 6000 : 3500);
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      setTheme: (theme) => set({ theme }),
      setAiModel: (aiModel) => set({ aiModel }),
      setHasAiKey: (hasAiKey) => set({ hasAiKey }),
    }),
    { name: 'lumen-ui', partialize: (s) => ({ theme: s.theme, aiModel: s.aiModel }) },
  ),
);

export const toast: UIState['toast'] = (message, opts) => useUI.getState().toast(message, opts);
