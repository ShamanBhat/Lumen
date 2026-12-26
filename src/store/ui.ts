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
export type AiProvider = 'claude' | 'local' | 'ollama';
/** `none` = not downloaded; `cached` = downloaded but not loaded into memory. */
export type LocalAiStatus = 'none' | 'cached' | 'loading' | 'ready' | 'error';
export interface LocalAi {
  status: LocalAiStatus;
  progress: number;
  text: string;
}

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
  /** `inline` docks the composer under `threadId` in the reader. */
  mode?: 'inline' | 'window';
  threadId?: string;
  /** Remote draft id once autosaved. */
  draftId?: string;
  includeQuote?: boolean;
}

export interface LabelMenuState {
  mode: 'label' | 'move';
  threadIds: string[];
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
  aiProvider: AiProvider;
  localModel: string;
  localAi: LocalAi;
  ollamaUrl: string;
  ollamaModel: string;
  ollamaOk: boolean;
  aiSetupOpen: boolean;
  density: Density;
  /** Board shows the reader docked beside the lanes instead of as a sheet. */
  boardSplit: boolean;
  sidebarCollapsed: boolean;
  /** Multi-selection, separate from the open thread. */
  selectedIds: string[];
  selectAnchor: string | null;
  /** Drag offset of the floating composer from its bottom-right home. */
  composerPos: { x: number; y: number };
  labelMenu: LabelMenuState | null;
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
  setAiProvider: (provider: AiProvider) => void;
  setLocalModel: (model: string) => void;
  setLocalAi: (localAi: LocalAi) => void;
  setOllama: (opts: { url?: string; model?: string; ok?: boolean }) => void;
  setAiSetupOpen: (open: boolean) => void;
  setDensity: (density: Density) => void;
  setBoardSplit: (on: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setSelection: (ids: string[], anchor?: string | null) => void;
  clearSelection: () => void;
  /** Ignored when `key` no longer matches the open composer. */
  patchComposer: (key: string, patch: Partial<Omit<ComposerState, 'key'>>) => void;
  setComposerPos: (pos: { x: number; y: number }) => void;
  openLabelMenu: (menu: LabelMenuState | null) => void;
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
      aiProvider: 'claude',
      localModel: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
      localAi: { status: 'none', progress: 0, text: '' },
      ollamaUrl: 'http://localhost:11434',
      ollamaModel: 'llama3.2',
      ollamaOk: false,
      aiSetupOpen: false,
      density: 'comfortable',
      boardSplit: false,
      sidebarCollapsed: false,
      selectedIds: [],
      selectAnchor: null,
      composerPos: { x: 0, y: 0 },
      labelMenu: null,

      setView: (view) =>
        set({ view, selectedThreadId: null, query: '', searchResults: null, selectedIds: [], selectAnchor: null }),
      setLayout: (layout) => set({ layout, selectedThreadId: null, selectedIds: [], selectAnchor: null }),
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
      setAiProvider: (aiProvider) => set({ aiProvider }),
      setLocalModel: (localModel) => set({ localModel }),
      setLocalAi: (localAi) => set({ localAi }),
      setOllama: ({ url, model, ok }) =>
        set((s) => ({ ollamaUrl: url ?? s.ollamaUrl, ollamaModel: model ?? s.ollamaModel, ollamaOk: ok ?? s.ollamaOk })),
      setAiSetupOpen: (aiSetupOpen) => set({ aiSetupOpen }),
      setDensity: (density) => set({ density }),
      setBoardSplit: (boardSplit) => set({ boardSplit }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      setSelection: (selectedIds, anchor) =>
        set((s) => ({ selectedIds, selectAnchor: anchor === undefined ? s.selectAnchor : anchor })),
      clearSelection: () => set({ selectedIds: [], selectAnchor: null }),
      patchComposer: (key, patch) => set((s) => (s.composer?.key === key ? { composer: { ...s.composer, ...patch } } : {})),
      setComposerPos: (composerPos) => set({ composerPos }),
      openLabelMenu: (labelMenu) => set({ labelMenu }),
    }),
    {
      name: 'lumen-ui',
      partialize: (s) => ({
        theme: s.theme,
        palette: s.palette,
        accent: s.accent,
        aiModel: s.aiModel,
        aiProvider: s.aiProvider,
        localModel: s.localModel,
        ollamaUrl: s.ollamaUrl,
        ollamaModel: s.ollamaModel,
        layout: s.layout,
        homeLayout: s.homeLayout,
        density: s.density,
        boardSplit: s.boardSplit,
        sidebarCollapsed: s.sidebarCollapsed,
        composerPos: s.composerPos,
      }),
    },
  ),
);

/** Whether an AI request can run without first asking the user to set something up. */
export function aiReady(s: Pick<UIState, 'aiProvider' | 'hasAiKey' | 'localAi' | 'ollamaOk'>): boolean {
  if (s.aiProvider === 'claude') return s.hasAiKey;
  if (s.aiProvider === 'ollama') return s.ollamaOk;
  return s.localAi.status !== 'none' && s.localAi.status !== 'error';
}

export const useAiReady = () => {
  const aiProvider = useUI((s) => s.aiProvider);
  const hasAiKey = useUI((s) => s.hasAiKey);
  const localAi = useUI((s) => s.localAi);
  const ollamaOk = useUI((s) => s.ollamaOk);
  return aiReady({ aiProvider, hasAiKey, localAi, ollamaOk });
};

export const toast: UIState['toast'] = (message, opts) => useUI.getState().toast(message, opts);
