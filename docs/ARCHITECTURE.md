# Architecture

Lumen is a single React app that runs in the browser and inside a Tauri 2 desktop shell. There is no server: the client talks directly to the Gmail API, Microsoft Graph and (optionally) an AI provider (Anthropic, a local Ollama server, or an in-browser WebLLM model), and keeps a local cache in IndexedDB.

```mermaid
flowchart LR
  subgraph UI[React UI]
    Layouts[Layouts: board, classic, focus, chat, brief]
    Composer
    Palette[Command palette]
  end
  Store[(zustand UI store)]
  DB[(Dexie / IndexedDB)]
  Sync[sync: engine + outbox]
  Providers[providers: Gmail, Graph, Demo]
  Auth[auth: OAuth + tokens]
  Platform[platform: web or Tauri]
  AI[ai: Anthropic / WebLLM / Ollama]

  Layouts -- useLiveQuery --> DB
  Layouts --> Store
  Layouts -- actions --> Sync
  Composer -- queueSend --> Sync
  Sync --> DB
  Sync --> Providers
  Providers --> Auth
  Auth --> Platform
  Layouts --> AI
```

## Data flow in one sentence

The UI **reads only from IndexedDB** (via `useLiveQuery`), **writes through the sync layer** (optimistic local change + queued remote op), and the sync engine **pulls from providers into IndexedDB** in the background.

## Modules

### `src/platform/`: platform adapter

`web.ts` and `tauri.ts` implement one interface (`types.ts`) for OAuth authorization, token requests, secure storage, opening external links and notifications. Tauri is detected with `'__TAURI_INTERNALS__' in window`. The Rust side (`src-tauri/src/lib.rs`) provides `secure_get/set/delete` (OS keychain, chunked) and `oauth_token` (token exchange restricted to Google/Microsoft endpoints).

### `src/auth/`: accounts and tokens

- `oauth.ts`: PKCE authorization (web popup + `BroadcastChannel`, or desktop loopback).
- `tokens.ts`: in-memory access-token cache, refresh, persistence via the platform adapter.
- `accounts.ts`: add / reconnect / remove accounts and the demo account.
- `config.ts`: client IDs and scopes from `VITE_*` env vars.

An `AuthRequiredError` marks the account in `useUI.reauth`, and the UI offers **Reconnect**. See [OAUTH_SETUP.md](OAUTH_SETUP.md).

### `src/providers/`: mail backends

All providers implement `MailProvider` (`types.ts`): `listFolders`, `listThreads`, `search`, `getThread`, `modify`, `send`, `getAttachment`. `providerFor(account)` caches one instance per account.

- `gmail.ts`: Gmail API. Threads are **complete** (labels come from all messages).
- `graph.ts`: Microsoft Graph. Conversations are **partial per folder** and merged locally (`completeThreads = false`). Every request sends `Prefer: IdType="ImmutableId"` so ids survive moves.
- `demo.ts` + `demo-data.ts`: in-memory provider for demo mode (regenerated on reload).

Provider-specific logic stays in this folder.

### `src/db/`: local cache

Dexie database `lumen`:

| Table      | Key        | Indexes                            | Notes                         |
| ---------- | ---------- | ---------------------------------- | ----------------------------- |
| `accounts` | `id`       |                                    |                               |
| `folders`  | `id`       | `accountId`, `role`                | `role`: inbox, sent, trash, … |
| `threads`  | `id`       | `accountId`, `date`, `*folderKeys` | `folderKeys` is multi-entry   |
| `messages` | `id`       | `threadId`, `accountId`            |                               |
| `outbox`   | `++id`     | `accountId`                        | queued remote ops             |
| `meta`     | `key`      |                                    | misc key/value                |
| `lanes`    | `threadId` | `lane`, `accountId`                | board lane; no row = inbox    |

Folder and thread ids are `` `${accountId}:${remoteId}` `` (`fkey()`), so multiple accounts share tables safely.

### `src/sync/`: sync and actions

- `engine.ts`: folder sync with reconciliation and pagination (`syncFolder`, `syncAccount`, `loadMore`), thread bodies on demand (`loadThread`), server search (`remoteSearch`), and background polling (`startBackgroundSync`: every 60 s and on window focus/online). Graph partial threads are merged in `upsertThreads`.
- `transform.ts`: pure optimistic thread transforms (archive, trash, star, read, move to inbox). Unit-tested.
- `outbox.ts`: `applyThreadAction` writes the optimistic result and an outbox op in one transaction; `flushOutbox` replays ops in order, stops on transient errors (retried next tick) and gives up after 3 attempts with a toast. Actions that change the inbox unread state also adjust the inbox folder's `unread` count optimistically, then re-fetch the server counts once the outbox is empty. `queuePurge` (Delete forever, Trash only) removes the thread, its messages and lane locally and queues a `purge` op that calls `MailProvider.purge` (Gmail `threads.delete`, Graph per-message `DELETE`). Threads with pending ops are skipped by `upsertThreads` so a sync can't resurrect them.
- `actions.ts`: user-level actions with **Undo** toasts; `runBulkAction` applies one action to a multi-selection with a single toast.
- `drafts.ts`: composer autosave. One saver per composer key runs saves sequentially, coalesces to the latest edit and deletes the old draft on an account switch; `MailProvider.saveDraft`/`getDraft`/`deleteDraft`, and `send(draft, draftId)` sends a saved draft.
- `labels.ts`: `createLabel` (`MailProvider.createFolder`), `moveThreadsToFolder` (system folders map to actions) and `setLabel` (Gmail add/remove), all optimistic through the `label` outbox op with Undo.
- `lanes.ts`: board lanes, `moveToLane`, `moveManyToLane` (one undo for a multi-selection), `resolveLane` (a new unread message bounces Waiting/Done threads back to the inbox) and `autoSort` (AI if a provider is ready, otherwise or on failure heuristics; never archives).
- `triage.ts`: pure `heuristicLabel` / `briefSection` with no runtime imports, so it's unit-testable.

### `src/features/`: UI

| Feature                 | Purpose                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sidebar`               | Accounts, folders, labels, layout entry                                                                                                                                  |
| `thread-list`, `reader` | Classic layout list and reader; `MessageBody` renders email safely; `QuickActions` shows smart chips from `lib/smart.ts`                                                 |
| `board`                 | Kanban lanes with drag and drop (dnd-kit), shared `ReaderSheet` slide-over, or `DockedReader` in a split pane (`boardSplit`)                                             |
| `focus`                 | One-at-a-time card deck over the board's inbox lane                                                                                                                      |
| `chat`                  | Threads grouped by counterparty, plain-text bubbles, quick reply                                                                                                         |
| `brief`                 | Daily brief sections, bulk archive, optional AI digest                                                                                                                   |
| `composer`              | TipTap v2 editor, `/` menu, attachments, reply/forward drafts, address autocomplete (`lib/contacts.ts`, ranked from cached thread participants by frequency and recency) |
| `command-palette`       | cmdk palette for navigation and actions                                                                                                                                  |
| `settings`              | Accounts, appearance (theme, palette, accent, layout), AI provider, shortcuts; `AiSetupDialog` (first AI use)                                                            |
| `onboarding`            | First run: sign in or explore demo mail                                                                                                                                  |

`App.tsx` renders the sidebar and the active layout in one `react-resizable-panels` group. `layout` is what's showing; `homeLayout` (persisted) is the user's chosen default. `V` toggles between `homeLayout` and Classic. Collapsing the sidebar morphs it into an icon rail: its content keeps the expanded width and is clipped by the panel, and the panel group gets `data-sidebar-anim` for the 600ms toggle so all panels and the `.morph*` elements transition together.

### `src/store/ui.ts`: UI state

zustand v5. Persisted keys (`lumen-ui` in localStorage): `theme`, `palette`, `accent`, `aiModel`, `aiProvider`, `localModel`, `ollamaUrl`, `ollamaModel`, `layout`, `homeLayout`, `density`, `boardSplit`. Everything else (selection, view, query, dialogs, toasts, `syncedAt`, `localAi`, `ollamaOk`) is session state.

### `src/ai/`

- `index.ts`: the prompts and features (`summarizeThread`, `suggestReplies`, `improveWriting`, `briefDigest`, `classifyThreads`) plus `ensureAi()`, which opens the "Set up AI" dialog when the chosen provider isn't ready (`aiReady()` in the store). A private `stream()` dispatches on `aiProvider`; the email budget is smaller for local models.
- `anthropic.ts`: Messages API client (SSE). The key comes from secure storage.
- `webllm.ts` + `webllm.worker.ts`: `@mlc-ai/web-llm` in a Web Worker on WebGPU. The library is dynamically imported, so it stays out of the main bundle. `loadLocal()` reports download progress into `localAi`; weights are cached by the browser.
- `ollama.ts`: `/api/chat` NDJSON streaming and `/api/tags`; only loopback URLs are accepted (`isLoopback`, tested).

AI output is always rendered as plain text.

## Theming and motion

- **Tokens** live in `src/index.css` (Tailwind v4 `@theme inline`). Themes are palette × mode, scoped by `data-mode`, `data-palette` and `data-accent` on `<html>` (set by `useApplyTheme()` in `src/hooks/data.ts`). Palettes are listed in `src/lib/themes.ts`.
- **Glass**: main panes use `.glass` (translucent background + backdrop blur) over a `--wallpaper` mesh gradient. Mode/palette switches fade the live DOM (`.theme-fade`) so the blur is preserved.
- **Motion**: one easing curve for everything. `src/lib/motion.ts` exports `EASE`, `MOTION.snappy|sheet|gentle|pop`, `shake()` (invalid-input feedback) and a `RELEASE` spring for drag snap-back; CSS mirrors them via `--motion-ease` / `--motion-snappy` / `--motion-exit`. `MotionConfig` uses `reducedMotion="user"`.
- **Loading**: lists and the board show `.skeleton` shimmer placeholders until the view's folder has synced its first page (`useViewSynced`, based on the `next:<folderId>` meta key).
- **Daylight (dynamic palette)**: `src/lib/sun.ts` (pure, tested) estimates sunrise/sunset from the date and the IANA time zone (a small zone → lat/lon table, no geolocation) and returns the sky phase (`dawn|day|dusk|night`, ±45 min around sunrise/sunset) plus the sun's or moon's progress across the sky. `skyPaint()` blends wallpaper stops, horizon glow, star opacity and accent between keyframes (golden hour, dusk, blue hour, night, pre-dawn, dawn, morning, day; squeezed on short days/nights), and the light and dark timelines meet at a shared mid-tone at sunrise/sunset so the mode switch only changes glass and text. `useSky()` ticks on each minute boundary and on `visibilitychange`/`focus` (catch-up after sleep); `useApplyTheme()` writes the paint as inline `--sky-*` variables plus `data-sky-live` on `<html>`, which the `[data-palette='daylight'][data-sky-live]` CSS block turns into `--wallpaper`/`--accent`/`--chrome` (no CSS transition: per-minute steps are invisible and avoid repainting the blurred glass every frame). It also sets `data-sky` and returns the sky to `App`, which renders `SkyOrb` (portaled, fixed, `z-index: -1`, behind the glass) on an arc. The per-sky CSS blocks (`:where([data-sky=…])`) remain as static fallbacks for the Settings previews; accent presets still win at equal specificity. It is marked `dynamic` in `PALETTES` (shown under "Dynamic themes" in Settings) and ignores the light/dark setting: `useIsDark()` is light while the sun is up and dark after sunset.

## Testing

Vitest covers the pure modules: `lib/mime`, `lib/utils`, `lib/contacts`, `lib/smart`, `sync/transform` and `sync/triage`. UI is verified manually in the browser.
