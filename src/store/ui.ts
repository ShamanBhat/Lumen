import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Address, OutgoingAttachment, ReplyRef } from '@/lib/types';
import type { PaletteId } from '@/lib/themes';

export type View = { kind: 'inbox' } | { kind: 'unread' } | { kind: 'starred' } | { kind: 'folder'; folderId: string };
export type Theme = 'system' | 'light' | 'dark';
export type Layout = 'board' | 'classic' | 'focus' | 'chat' | 'brief';
export type SettingsTab = 'accounts' | 'appearance' | 'ai' | 'shortcuts';
export type Filters = { unread: boolean; starred: boolean; attachments: boolean };
export type Density = 'compact' | 'comfortable' | 'roomy';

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
  layout: Layout;
  /** Layout chosen in Appearance; `layout` is whatever is showing right now. */
  homeLayout: Layout;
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
  /** Thread awaiting "Delete forever" confirmation. */
  purgeId: string | null;
  composer: ComposerState | null;
  syncing: boolean;
  syncedAt: number | null;
  reauth: Record<string, true>;
  toasts: Toast[];
  theme: Theme;
  palette: PaletteId;
  /** null = theme default; otherwise a preset id from ACCENTS or a #rrggbb color. */
  accent: string | null;
  aiModel: string;
  hasAiKey: boolean;
  density: Density;
  /** Board shows the reader docked beside the lanes instead of as a sheet. */
  boardSplit: boolean;
  setView: (view: View) => void;
  setLayout: (layout: Layout) => void;
  setHomeLayout: (layout: Layout) => void;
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
  askPurge: (id: string | null) => void;
  openComposer: (init?: Partial<Omit<ComposerState, 'key'>>) => void;
  closeComposer: () => void;
  setSyncing: (syncing: boolean) => void;
  markReauth: (accountId: string, needed: boolean) => void;
  toast: (message: string, opts?: { tone?: Toast['tone']; action?: Toast['action'] }) => void;
  dismissToast: (id: string) => void;
  setTheme: (theme: Theme) => void;
  setPalette: (palette: PaletteId) => void;
  setAccent: (accent: string | null) => void;
  setAiModel: (model: string) => void;
  setHasAiKey: (has: boolean) => void;
  setDensity: (density: Density) => void;
  setBoardSplit: (on: boolean) => void;
}

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      layout: 'board',
      homeLayout: 'board',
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
      purgeId: null,
      composer: null,
      syncing: false,
      syncedAt: null,
      reauth: {},
      toasts: [],
      theme: 'system',
      palette: 'aurora',
      accent: null,
      aiModel: 'claude-sonnet-4-5',
      hasAiKey: false,
      density: 'comfortable',
      boardSplit: false,

      setView: (view) => set({ view, selectedThreadId: null, query: '', searchResults: null }),
      setLayout: (layout) => set({ layout, selectedThreadId: null }),
      setHomeLayout: (homeLayout) => set({ homeLayout, layout: homeLayout, selectedThreadId: null }),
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
      askPurge: (purgeId) => set({ purgeId }),
      openComposer: (init = {}) =>
        set({
          composer: { key: crypto.randomUUID(), to: [], cc: [], bcc: [], subject: '', html: '', attachments: [], ...init },
        }),
      closeComposer: () => set({ composer: null }),
      setSyncing: (syncing) => set(syncing ? { syncing } : { syncing, syncedAt: Date.now() }),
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
      setPalette: (palette) => set({ palette }),
      setAccent: (accent) => set({ accent }),
      setAiModel: (aiModel) => set({ aiModel }),
      setHasAiKey: (hasAiKey) => set({ hasAiKey }),
      setDensity: (density) => set({ density }),
      setBoardSplit: (boardSplit) => set({ boardSplit }),
    }),
    {
      name: 'lumen-ui',
      partialize: (s) => ({
        theme: s.theme,
        palette: s.palette,
        accent: s.accent,
        aiModel: s.aiModel,
        layout: s.layout,
        homeLayout: s.homeLayout,
        density: s.density,
        boardSplit: s.boardSplit,
      }),
    },
  ),
);

export const toast: UIState['toast'] = (message, opts) => useUI.getState().toast(message, opts);
