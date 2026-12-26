# Lumen – project instructions

Lumen is a modern email client inspired by Notion and Apple Mail. It is one React codebase that runs as a **web app** and as a **Tauri 2 desktop app**. It connects to **Gmail (Gmail API)** and **Outlook (Microsoft Graph)** through OAuth and has **no backend server**.

## Stack

- React 18 + TypeScript (strict) + Vite 6 + Tailwind CSS v4 (design tokens via `@theme inline` CSS variables in `src/index.css`; light/dark via `.dark` class)
- Visual style: "glass + vivid gradient" (Arc / macOS). `--wallpaper` mesh gradient on `body`; main panes use the `.glass` class (translucent `--bg` + backdrop blur), floating with an 8px gap; the sidebar is transparent on the wallpaper. Overlays (composer, palette, settings, reader sheet) use `bg-elevated`/`--sheet` + `backdrop-blur-2xl`. Accent is violet (`--accent`). Avoid opaque solid page backgrounds and beige/cream tones.
- Corners are G2 squircles via `corner-shape: squircle` inside an `@supports` block in `src/index.css` (Chromium/WebView2; Safari/Firefox fall back to plain rounding). That block also scales up the `--radius-*` tokens about 1.3× so squircles keep the same optical size, and `.rounded-full` stays `round`. Just use the normal `rounded-*` classes.
- Motion: everything eases in and out on one curve. Use `src/lib/motion.ts` (`EASE`/`EASE_CSS`, eased tweens `MOTION.snappy|sheet|gentle|pop`, `fade()`) and never hard-code durations or beziers. The only spring is `RELEASE`, used for drag snap-back because it carries over the release velocity. `App` wraps everything in `<MotionConfig transition={MOTION.snappy}>`, and Tailwind's default transition uses the same `EASE` (240ms).
- Star feedback: `StarIcon` (buttons; key it by thread id) and `StarBadge` (row/card badges) in `src/components/ui.tsx` pop with a sparkle burst only when `starred` changes, never on mount. `Burst` (tone `amber|accent`, size `sm|lg`) is reused for the inbox-zero celebrations in Focus and the board inbox lane, which fire only when the queue empties while you're watching.
- CSS-driven motion uses `--motion-ease`/`--motion-snappy`/`--motion-exit` in `index.css` (mirrors `MOTION`). Radix dialogs (palette, Settings) animate via `.anim-overlay`/`.anim-dialog` on `data-state`; Radix waits for the exit animation. Mode/palette switches fade the live DOM in `useApplyTheme`: a temporary `.theme-fade` class on `<html>` transitions colors, and `body::before` fades out the old wallpaper (`--wallpaper-prev`). Don't use `startViewTransition` for this, because its snapshots drop the `.glass` backdrop blur. Accent picks apply instantly.
- Sidebar active item is a shared `layoutId="nav-active"` pill (nav has `layoutScroll`). Account and label lists expand via `Collapsible` (height + staggered item variants). Layout panes fade in via enter-only `LayoutEnter` in `App`. `ThreadList` staggers rows in when the view (inbox/unread/starred/folder) changes: it waits for the live query's new rows, bumps a `gen` key, and only rows mounted within `ENTER_WINDOW_MS` animate (not scroll-mounted ones). `App` uses one `PanelGroup` (`lumen-panels`) for all layouts with a persistent `id="sidebar"` panel (panels need `id`/`order`), so its width glides on layout switch via a CSS `flex-grow` transition (disabled while dragging). `MotionConfig` uses `reducedMotion="user"`.
- Logo: `Logo` (`src/components/ui.tsx`) is a background-less envelope stroked in `--accent`; `open` morphs the flap up and slides a letter out. The sidebar opens it when the inbox has no unread mail. Next to it, `Wordmark` is a single-stroke script "lumen" SVG in `text-fg` that draws itself in once on mount (CSS `.wordmark-draw`, `pathLength=1`). The desktop icon (`app-icon.svg`) is the wordmark's looped "l" in white on the gradient tile; regenerate with `npx tauri icon app-icon.svg`.
- Trash animation: `runThreadAction(…, 'trash')` calls `dustOut(id)` (`src/lib/dust.ts`) before the removal. It clones each visible, unoccluded `[data-thread-id]` element (classic rows, board cards, the `Reader` content) into a body-level layer (z-30), clipped to its scroll containers (cloned iframes get their reveal animation disabled), and dissolves it: the element's area is partitioned into 12 disjoint speck masks (canvas → data URL, left cells in earlier layers), and each masked copy drifts up-right and fades via WAAPI with a staggered delay, so it sweeps left to right. Only static masks + transform/opacity animate (compositor-friendly; per-frame SVG filters were too slow in Safari), and the animations start after two rAFs so a slow first paint doesn't eat the start. The real removal isn't delayed (the source element is `visibility: hidden` during the dust, since Safari's IndexedDB can lag); `[data-dusting]` on `<html>` delays the `.virtual-row` transform transition so classic rows close the gap after the dust.
- Press feedback: icon-sized controls `active:scale-95`, wide buttons/cards `active:scale-[0.98]`. Hover action bars fade/slide in (opacity + `pointer-events`, also on `group-focus-within`), never `hidden`/`flex` toggles.
- Themes = palette × mode. Tokens are scoped by attributes on any element: `[data-mode=light|dark]` (base tokens, which carry the default Aurora palette), `[data-palette=daylight|ocean|sunset|forest|graphite|neon][data-mode=…]` (overrides `--wallpaper`, `--accent` and some glass tints), then `[data-accent=…][data-mode=…]` presets. `--selected` is derived from `--accent` via `color-mix`.
- `useApplyTheme()` sets `data-mode`, `data-palette` and `data-accent` plus the `.dark` class (needed by Tailwind `dark:`) on `<html>`. A custom hex accent is applied as inline `--accent`/`--accent-fg` (`readableOn()`). The store keys are `theme` (light/dark/system mode), `palette`, `accent` (null = theme default, a preset id, or `#rrggbb`).
- Theme lists live in `src/lib/themes.ts`. Settings previews render real tokens by putting `data-palette` and `data-mode` on the preview element. To add a theme: add it to `PALETTES` plus two CSS blocks (light and dark), and also give it a `--chrome` value for each mode.
- Daylight palette is dynamic: `src/lib/sun.ts` (pure, tested) derives sunrise/sunset from the time zone + date; `skyPaint()` blends the wallpaper/accent through keyframes (light and dark meet at a mid-tone at sunrise/sunset). `useSky()` ticks each minute and on tab focus/visibility; `useApplyTheme()` writes inline `--sky-*` vars + `data-sky-live` (CSS block `[data-palette='daylight'][data-sky-live]`), sets `data-sky` (`dawn|day|dusk|night`) and returns the sky for `SkyOrb` (portaled sun/moon on an arc behind the glass). Per-sky CSS (`:where([data-sky=…])`) is now only the static fallback for Settings previews; `[data-accent]` presets still win. Daylight is a `dynamic` palette (own "Dynamic themes" section in Settings) and ignores the mode setting: `useIsDark()` returns dark while the moon is up.
- Browser chrome tint: each palette/mode has a solid `--chrome` color, used as the `html` background-color (Safari 26+ samples this), and `useApplyTheme()` mirrors it into a single `<meta name="theme-color">` (older Safari, Chrome Android, PWAs). `index.html` ships media-scoped Aurora fallbacks for the first paint.
- State: zustand v5 (`src/store/ui.ts`); persisted (`lumen-ui` in localStorage) keys: `theme`, `palette`, `accent`, `aiModel`, `aiProvider` (`claude|local|ollama`), `localModel`, `ollamaUrl`, `ollamaModel`, `layout`, `homeLayout`, `density` (`compact|comfortable|roomy`: ThreadList `ROW_HEIGHT` map + board card padding), `boardSplit` (Board docks `DockedReader` in a `board-reader` panel instead of `ReaderSheet`). `syncedAt` (not persisted) is set when `setSyncing(false)`; the sidebar footer shows "Synced 2 min ago".
- Loading: `.skeleton` shimmer placeholders in ThreadList/Board until `useViewSynced(view)` (meta `next:<folderId>`) is true.
- Composer: `AddressField` autocompletes from `useContacts()` (`src/lib/contacts.ts`: `rankContacts`/`matchContacts`, tested); suggestions select via `onMouseDown` + `preventDefault` so blur doesn't commit first. Invalid input calls `shake()` from `motion.ts`; send plays the `FLY_OFF` exit (`flushSync` the `sent` flag before closing).
- Composer modes: `ComposerState.mode` is `inline` (docked under the thread via `InlineReply` in `Reader`, when `threadId` is the open thread) or `window` (draggable `ComposerWindow`, position in `composerPos`; an `AwayPill` shows an inline draft whose thread isn't open). `useComposerSession` autosaves 1.5s after edits through `src/sync/drafts.ts` (per-composer-key saver, sequential, coalesced) to the provider Drafts folder; close toasts "Draft saved", discard toasts Undo, and a draft is sent via `send(draft, draftId)`. `FormatToolbar` + `fontSize.ts` add TipTap text-style formatting.
- Selection: `selectedIds`/`selectAnchor` in the store (helpers in `src/lib/selection.ts`, tested). `BulkBar` (portaled) acts on it via `runBulkAction`/`moveManyToLane`; `LabelMenu` (cmdk dialog, `useUI.labelMenu`) labels (Gmail) or moves (`src/sync/labels.ts`). `MailDndProvider` in `App` owns the one `DndContext` + `DragOverlay`; Board renders its preview through `useDragOverlaySlot` and listens with `useDndMonitor`. Sidebar folders are drop targets (`useFolderDrop`). The sidebar collapses to a 56px rail (`sidebarCollapsed`, `$mod+\`) by morphing one tree: `<aside data-collapsed>` keeps the last expanded px width (`SidebarPanel` measures it) while the panel clips it, every icon sits on a 28px column, and `.morph`/`.morph-label`/`.morph-rail` (`index.css`) animate width/left/top/opacity only while `SidebarPanel` sets `data-sidebar-anim` on the panel group (600ms, all panels glide; drag-collapse stays instant).
- Reader quick actions: `src/lib/smart.ts` (pure, tested) detects codes, tracking numbers, events (`.ics` via `buildIcs`), phone numbers and unsubscribe links; `features/reader/QuickActions.tsx` renders chips above `MessageBody`, flattening HTML with an inert `DOMParser`.
- Local cache: Dexie / IndexedDB (`src/db/index.ts`), read in React via `useLiveQuery`
- UI libs: Radix Dialog, cmdk (command palette), tinykeys (shortcuts), @tanstack/react-virtual, react-resizable-panels, motion (`motion/react`), lucide-react, @dnd-kit/core (board drag & drop)
- Composer: TipTap **v2** (pinned; v3 has breaking API changes) with a custom `/` slash-menu extension
- AI: `src/ai/index.ts` holds the prompts and dispatches on `aiProvider` to Anthropic Messages API (streaming SSE, bring-your-own-key), on-device WebLLM (`webllm.ts`, Web Worker + WebGPU, dynamically imported) or local Ollama (`ollama.ts`, loopback URLs only). Features call `ensureAi()`, which opens `AiSetupDialog` when `aiReady()` is false. Local models get a smaller email budget.
- Tests: vitest **v3** (v2 bundles Vite 5 and breaks `vite.config.ts` types)
- Path alias: `@/` → `src/`

## Commands

- `npm run dev`: Vite dev server on http://localhost:1420
- `npm run build`: runs `tsc --noEmit`, then `vite build`
- `npm test`: vitest
- `npm run typecheck`: TypeScript only
- `npm run lint` / `npm run lint:fix`: ESLint 9 flat config (`eslint.config.js`). `react-hooks/exhaustive-deps` is a warning on purpose; many effects intentionally depend on a subset of values, so don't blindly add deps.
- `npm run format` / `npm run format:check`: Prettier (`.prettierrc.json`: single quotes, semicolons, `printWidth` 130, trailing commas)
- `npm run tauri dev` / `npm run tauri build`: desktop app (needs Rust and the MSVC build tools)
- Desktop icons: `npx tauri icon app-icon.svg` (if SVG is rejected, use a 1024px PNG)
- CI (`.github/workflows/ci.yml`, on push/PR to `main`): `npm ci`, typecheck, lint, format:check, test, build. There is no Tauri build in CI.

## Repository layout and docs

- Root: `README.md` (overview, quick start, scripts, limitations), `CONTRIBUTING.md` (checks, conventions, common tasks), `LICENSE` (MIT), `.env.example`, `.editorconfig`, `.gitattributes` (LF), `eslint.config.js`, `.prettierrc.json`.
- `docs/`: `ARCHITECTURE.md` (modules, Dexie schema, data flow, theming/motion), `OAUTH_SETUP.md` (Google Cloud + Microsoft Entra registration, env vars), `SECURITY.md` (email sandbox, MIME, tokens, AI, CSP, reporting), `SHORTCUTS.md` (keyboard reference).
- When behavior changes, update the matching doc in the same change: shortcuts → `docs/SHORTCUTS.md` (and the Settings shortcuts tab), security-relevant code → `docs/SECURITY.md`, OAuth scopes/redirects/env vars → `docs/OAUTH_SETUP.md` + `.env.example`, modules/schema → `docs/ARCHITECTURE.md`, user-facing features/limitations → `README.md`.
- Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `style:`, `test:`, `chore:`).

## Local environment notes (this machine)

- No system-wide Node or Rust. A portable Node 22 lives at `%LOCALAPPDATA%\node-portable\node-v22.12.0-win-x64`. Prepend it to PATH in every new shell:
  `$env:Path = "$env:LOCALAPPDATA\node-portable\node-v22.12.0-win-x64;" + $env:Path`
- The corporate network intercepts TLS. The npm `cafile` points to `%LOCALAPPDATA%\node-portable\windows-roots.pem` (exported Windows root certificates). Also set `NODE_EXTRA_CA_CERTS` to that file. Never disable `strict-ssl`.
- Rust and Tauri are not installed, so the desktop build has never been compiled.

## Architecture

- `src/platform/`: platform adapter (`web.ts`, `tauri.ts`). It handles OAuth authorize, token requests, secure storage, opening external links and notifications. Detect Tauri with `'__TAURI_INTERNALS__' in window`.
- `src/auth/`: OAuth (`oauth.ts`), token cache and refresh (`tokens.ts`), account add/reconnect/remove/demo (`accounts.ts`), env config (`config.ts`).
- `src/providers/`: the `MailProvider` interface (`types.ts`), with `gmail.ts`, `graph.ts`, and `demo.ts` + `demo-data.ts`. `providerFor(account)` caches one instance per account.
- `src/sync/`:
  - `engine.ts`: folder sync, reconciliation, pagination, remote search, background polling.
  - `outbox.ts`: optimistic actions plus a queued op log with retries. `queuePurge` deletes locally and queues a `purge` op (`MailProvider.purge`); an `AuthRequiredError` marks the account for Reconnect.
  - Trash: `archiveOrRestore`/`trashOrPurge` in `actions.ts` turn E into Move to Inbox and #/Delete into Delete forever (confirmed by `PurgeDialog` via `useUI.purgeId`/`askPurge`).
  - `transform.ts`: pure optimistic thread transforms.
  - `actions.ts`: user-level actions with undo toasts.
  - `lanes.ts`: board lanes and auto-sort.
- `src/features/`: `sidebar`, `thread-list`, `reader`, `composer`, `command-palette`, `settings`, `onboarding`, `board`, `focus`, `chat`, `brief`.
- `src/db/index.ts` tables: `accounts`, `folders` (`accountId`, `role`), `threads` (`accountId`, `date`, `*folderKeys`), `messages` (`threadId`, `accountId`), `outbox` (`++id`), `meta`, `lanes` (`threadId`; added in schema v2). Schema changes need a new `this.version(n)`.
- IDs: folders and threads use `` `${accountId}:${remoteId}` `` (`fkey()`). `Thread.folderKeys` holds Folder ids and is a Dexie multiEntry index.
- Gmail threads are "complete" (labels come from all messages). Graph threads are partial per folder and get merged in `upsertThreads` (`completeThreads` flag).
- Graph requests always send `Prefer: IdType="ImmutableId"` so message ids survive moves.

## Auth model (Apple Mail style, no backend)

- Public OAuth clients with PKCE; the user signs in through the system browser.
- **Desktop**:
  - Sign-in uses a loopback redirect via `tauri-plugin-oauth`. Google requires `127.0.0.1`; Microsoft requires `localhost`.
  - The token exchange runs in Rust (`oauth_token` command), restricted to the Google and Microsoft token endpoints, so no browser `Origin` header is sent.
  - Refresh tokens are stored in the OS keychain (`keyring` crate) and split into ≤1000-char chunks because of the Windows credential size limit. Access tokens stay in memory only.
- **Web**:
  - Sign-in uses a popup and `/auth/callback`; the result is sent back via BroadcastChannel (this survives COOP).
  - Tokens are kept in `sessionStorage` only.
  - Google on the web uses the implicit token flow (no client secret possible), so it gets **no refresh token**.
- `AuthRequiredError` marks the account in `useUI.reauth`, and the UI shows "Reconnect".
- Env vars (see `.env.example`): `VITE_GOOGLE_WEB_CLIENT_ID`, `VITE_GOOGLE_DESKTOP_CLIENT_ID`, `VITE_GOOGLE_DESKTOP_CLIENT_SECRET` (Google treats installed-app secrets as non-confidential), `VITE_MS_CLIENT_ID`.
- Sign-in buttons are disabled ("Not configured") until the relevant client ID is set. Google cannot show a sign-in prompt without a registered client ID.

## Security rules (keep these)

- Untrusted email HTML: render it only through `sanitizeEmail()` (DOMPurify) inside the sandboxed iframe in `MessageBody.tsx`. The sandbox is `allow-same-origin allow-popups allow-popups-to-escape-sandbox` with **no** `allow-scripts`, plus a srcdoc CSP that blocks remote loads unless the user clicks "Load images".
- The iframe needs a matching `color-scheme`, or it paints opaque white in dark mode. Only HTML that sets its own colors (`STYLED_RE`: color/background in `style`, `bgcolor`, `<font color>`, `<style>`) gets the white card in dark mode; unstyled HTML (e.g. our own sent mail) follows the theme.
- Body reveal (`MessageBody`): plain text streams in word by word (`.w` spans built from individually escaped and linkified tokens); HTML gets a CSS mask sweep. It is CSS-only (no iframe scripts), plays once per mount (`played` ref), and `srcDoc` is keyed on content, not the `message` object, so live-query re-emits don't reload it. `MessageCard` expands with `GrowBody` (animates real height).
- Links in emails open externally via `platform.openExternal`, only for `http(s):`, `mailto:` and `tel:`.
- MIME building (`src/lib/mime.ts`) strips CR/LF from all header input to prevent header injection. Keep the tests in `mime.test.ts`.
- AI prompts wrap email content as untrusted data and tell the model not to follow instructions inside it. AI output is rendered as plain text, never HTML.
- The Tauri CSP is in `src-tauri/tauri.conf.json` (`devCsp: null` for dev). Add any new API origin to `connect-src`.
- Never log or display tokens or API keys.

## Coding conventions

- zustand v5 with `useShallow`: **never create new functions or objects inside a selector** (it causes an infinite render loop). Select raw values and derive them outside.
- Anything `position: fixed` that must follow the viewport (drag overlays, popovers) must be portaled to `document.body`. The `.glass` panes use `backdrop-filter`, which turns them into the containing block for fixed descendants and offsets them.
- Import `ReactNode` and similar types explicitly; don't use the `React.` namespace.
- Comments: only state what the code can't show on its own, in one short line.
- Prefer editing existing modules over adding abstractions. Keep provider-specific logic inside `src/providers/*`.

## Layouts

- `Layout = board | classic | focus | chat | brief` (`LAYOUTS` in `src/lib/layouts.ts`). `layout` is what's showing; `homeLayout` (persisted) is the one picked in Settings → Appearance (preview cards) or via the palette "Layout: …" commands.
- `App.tsx` renders the sidebar plus one glass pane. The `ReaderSheet` slide-over is shared by board, chat and brief; focus embeds `Reader` directly.
- The sidebar's top item is `homeLayout`. Folder clicks switch to classic, and `V` jumps between `homeLayout` and classic.
- **Focus** (`features/focus`): the queue is the board's inbox lane, ordered by unread-at-first-sight so opening a thread doesn't reorder it. A missing selection auto-picks the item at the last index.
  - Card-deck transitions use a `Dir` passed to the variants as `custom`. For J/K it is inferred from the index change (the keys are global shortcuts); archive, lane moves and Skip set `pendingDir` explicitly. Each card renders `<Reader threadId={id} />` so an exiting card keeps its own content.
  - Navigation: K = next and J = back (in every layout). In Focus, →/← work too, along with the chevron buttons, dragging the card (left = next; for a mouse, only outside the message `article`s, so text stays selectable), and a horizontal trackpad swipe (one card per gesture, via a non-passive `wheel` listener). Navigation stops at the ends of the queue; only Skip wraps.
- **Chat** (`features/chat`): threads are grouped by the counterparty's email (latest 10 threads per person). Bubbles are plain text with quoted history stripped (`stripQuoted`). Quick reply uses `buildReplyDraft()` + `queueSend()`.
- **Daily brief** (`features/brief`): sections come from `briefSection()` in `src/sync/triage.ts` (pure, tested). It uses the lane first, then heuristics. Updates and Newsletters have "Archive all" with undo. The AI digest (`briefDigest`) only runs on a button click.
- `src/sync/triage.ts` holds `heuristicLabel`/`briefSection` with no runtime imports, so they're unit-testable. `lanes.ts` imports from it.

## Board view (default layout)

- Lanes: `inbox | reply | waiting | later | done` (`LANES` in `src/sync/lanes.ts`).
- Lane assignments are stored in the Dexie `lanes` table (no row = inbox).
- `applyThreadAction`: `archive` writes lane `done`; `moveToInbox` and `trash` delete the lane row.
- `resolveLane()`: a newer unread message bounces `waiting` and `done` threads back to the inbox.
- Ways to move a card: drag and drop (dnd-kit, 6px activation distance), keys `1`–`5`, or the lane bar in `ReaderSheet`. Every move offers Undo.
- Auto-sort uses AI (`classifyThreads`) when a provider is ready; otherwise, or if the model's output isn't valid JSON, it falls back to `heuristicLabel`. It never auto-archives.
- Lane-change highlight: `Board` remembers each card's last-rendered lane (`lastLane` ref). When a card appears in a different lane, a lane-colored ring/tint overlay fades out on the card and the column count pill pulses (`FLASH_MS`). This covers every move source with no hooks in the sync code. It respects `useReducedMotion()`.
- `V` toggles board/classic and `g b` opens the board. Sidebar folder clicks switch to the classic layout.

## Demo mode

- "Or explore with sample mail" on onboarding calls `addDemoAccount()`, which creates an account with `demo: true`, backed by the in-memory `DemoProvider`.
- Demo state lives in memory. Reloading the page regenerates the sample data, so read/archive state resets, while lanes persist in IndexedDB.

## Known limitations / TODO

- The web Google sign-in has no refresh token, so the account needs a "Reconnect" roughly every hour. The desktop app doesn't have this problem.
- Web tokens and the AI key are kept per browser session only (`sessionStorage`).
- Sync polls the first page of the inbox and Drafts (plus the currently open folder) every 60s and on focus/online; Drafts also re-syncs after a new draft, a draft send or a discard (`syncDrafts`), which drives the sidebar Drafts count (`useDraftCounts`, cached threads). Inbox and Spam carry server unread counts (`Folder.unread` from `listFolders`), adjusted optimistically in `applyThreadAction`. There is no Gmail `history` or Graph `delta` sync yet.
- Lanes are stored locally and don't sync across devices. Planned: store them as Gmail labels (e.g. `Lumen/To reply`) or Outlook categories.
- Outlook attachments are limited to 3 MB per message (no upload sessions). Total attachments are capped at 20 MB.
- Forwarding doesn't include the original message's attachments.
- Graph "archive" moves every message in the conversation, including sent items.
- Address autocomplete only knows people from cached threads (no provider contacts API).
- There is no web CSP header (configure it at the hosting layer). Vite dev's inline scripts break a meta CSP.
- The main JS chunk is about 830 kB (unsplit; Vite warns about it).
- Google's `https://mail.google.com/` scope (needed for permanent delete) is restricted; accounts connected with the old `gmail.modify` scope must reconnect. A public release requires Google verification and a security assessment; testing mode allows 100 test users and shows an "unverified app" warning.
- Corporate Google Workspace or Microsoft tenant policies may block consent to unverified apps.
- The desktop build has never been compiled, and push notifications (webhooks) are not implemented.
