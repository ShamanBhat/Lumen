# Lumen

A modern email client for **Gmail** and **Outlook**, inspired by Notion and Apple Mail. One React codebase runs as a **web app** and as a **Tauri 2 desktop app**. There is **no backend server**: Lumen talks directly to the Gmail API and Microsoft Graph via OAuth, and caches mail locally in IndexedDB.

> Status: early development (v0.1.0). The web app is functional; the desktop build has not been compiled yet.

## Highlights

- **Five layouts**: a triage **Board** (Inbox → To reply → Waiting on → Read later → Done), **Classic** three-pane, **Focus** (one conversation at a time, swipeable), **Chat** (people-first bubbles) and a **Daily brief**.
- **Gmail + Outlook**, multiple accounts, unified inbox.
- **Keyboard-first**: command palette (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>), Gmail-style shortcuts, `1`–`5` to move cards between lanes. See [docs/SHORTCUTS.md](docs/SHORTCUTS.md).
- **Optimistic and offline-tolerant**: actions apply instantly, queue in an outbox with retries, and offer Undo. Conversations in Trash can be moved back to the Inbox or deleted forever.
- **AI, your choice of engine**: thread summaries, suggested replies, writing help, board auto-sort and a daily digest. Run a small model **on this device** (WebGPU, downloaded once), use **Ollama** on your computer, or bring your own **Anthropic** key. Optional; heuristics are used without AI.
- **Rich composer**: TipTap editor with a formatting toolbar (font, size, color, highlight, alignment, lists, links), a `/` command menu, attachments and address autocomplete from your recent correspondents. Replies open inline under the conversation and can pop out into a draggable window. Unsent mail autosaves to your provider's Drafts folder; after sending, the toast links to the sent message.
- **Multi-select and labels**: Ctrl/⌘-click, Shift-click or checkboxes in the list and on the board, with a floating action bar. Create labels or folders and apply them from a menu (<kbd>L</kbd>/<kbd>M</kbd>) or by dragging conversations onto the sidebar.
- **Collapsible sidebar**: shrinks to an icon rail (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>\\</kbd>).
- **Smart quick actions** in the reader: copy one-time codes, track UPS/USPS/FedEx/DHL parcels, add invites to your calendar (`.ics`), call phone numbers and unsubscribe from newsletters.
- **Themes**: light/dark/system × seven palettes (Aurora, Daylight, Ocean, Sunset, Forest, Graphite, Neon) with custom accents, on a glass-and-gradient design. Daylight is dynamic: the sky, accent, light/dark mode and a sun or moon drifting across the screen follow your local sunrise and sunset. Three list densities.
- **Board split view**: open conversations in a slide-over sheet or docked side by side.
- **Safe email rendering**: sanitized HTML in a script-less sandboxed iframe, remote images blocked until you allow them. See [docs/SECURITY.md](docs/SECURITY.md).
- **Demo mode**: explore the app with sample mail, no account needed.

## Quick start

Requirements: **Node.js 22+** and npm.

```bash
npm install
npm run dev
```

Open http://localhost:1420 and choose **"Or explore with sample mail"** to try Lumen without any credentials.

To sign in with real accounts, register OAuth clients and fill in `.env`:

```bash
cp .env.example .env
```

Step-by-step instructions for Google Cloud and Microsoft Entra (Azure) are in [docs/OAUTH_SETUP.md](docs/OAUTH_SETUP.md). Sign-in buttons show "Not configured" until the matching client ID is set.

## Scripts

| Command                           | Description                                  |
| --------------------------------- | -------------------------------------------- |
| `npm run dev`                     | Vite dev server on http://localhost:1420     |
| `npm run build`                   | Type-check, then production build to `dist/` |
| `npm run preview`                 | Serve the production build locally           |
| `npm test`                        | Run unit tests (Vitest)                      |
| `npm run typecheck`               | TypeScript only                              |
| `npm run lint` / `lint:fix`       | ESLint                                       |
| `npm run format` / `format:check` | Prettier                                     |
| `npm run tauri dev`               | Run the desktop app (needs Rust)             |
| `npm run tauri build`             | Build desktop installers                     |

## Desktop app (Tauri)

Prerequisites: the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) (Rust, plus the MSVC build tools and WebView2 on Windows).

```bash
npx tauri icon app-icon.svg   # generate src-tauri/icons (use a 1024px PNG if SVG is rejected)
npm run tauri dev
```

On desktop, sign-in uses a loopback redirect in the system browser, refresh tokens are stored in the OS keychain, and token exchange runs in Rust.

## Project structure

```
src/
  App.tsx            Layout shell (sidebar + active layout)
  ai/                AI prompts + providers (Anthropic, on-device WebLLM, Ollama)
  auth/              OAuth (PKCE), token cache/refresh, accounts
  components/        Shared UI primitives and toasts
  db/                Dexie (IndexedDB) schema
  features/          board, brief, chat, focus, classic list/reader, composer, palette, settings, sidebar, onboarding
  hooks/             Live-query data hooks, theme, global shortcuts
  lib/               Types, MIME, sanitizing, themes, motion tokens, utils
  platform/          Web vs Tauri adapter (auth, secure storage, links, notifications)
  providers/         MailProvider implementations: Gmail, Microsoft Graph, demo
  store/             UI state (zustand)
  sync/              Sync engine, outbox, optimistic transforms, lanes, triage
src-tauri/           Rust shell: keychain storage, OAuth token exchange, plugins, CSP
docs/                Architecture, OAuth setup, security, shortcuts
```

A deeper walkthrough is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [OAuth setup](docs/OAUTH_SETUP.md)
- [Security model](docs/SECURITY.md)
- [Keyboard shortcuts](docs/SHORTCUTS.md)
- [Contributing](CONTRIBUTING.md)

## Known limitations

- **Web + Google**: the browser flow can't receive a refresh token, so Google accounts need "Reconnect" about every hour. The desktop app doesn't have this limit.
- **Outlook labels**: Outlook folders are exclusive, so labeling an Outlook conversation moves it into that folder.
- Web tokens and the AI key are kept per browser session (`sessionStorage`).
- On-device AI needs WebGPU (recent Chrome/Edge, Safari 26, the Windows desktop app) and a one-time model download (0.8–2 GB). Small models give simpler answers than Claude.
- Ollama only accepts requests from allowed origins: set `OLLAMA_ORIGINS` to the app's origin (e.g. `http://tauri.localhost` for the Windows desktop app) if connecting fails.
- Sync polls every 60 s and on focus/online; no Gmail `history` / Graph `delta` sync or push notifications yet.
- Board lanes are stored locally and don't sync across devices.
- Outlook attachments are limited to 3 MB per message; total attachments are capped at 20 MB. Forwarding doesn't include the original attachments.
- Gmail's `https://mail.google.com/` scope is restricted: a public release requires Google verification. Organization policies may block consent to unverified apps.
- No web CSP header (configure it at your host).

## License

[MIT](LICENSE)
