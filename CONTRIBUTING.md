# Contributing to Lumen

Thanks for helping out! This guide covers setup, the checks every change must pass, and the conventions the codebase relies on.

## Setup

1. Install **Node.js 22+**. For the desktop app, also install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).
2. `npm install`
3. `npm run dev` and open http://localhost:1420. Demo mode ("Or explore with sample mail") needs no credentials.
4. For real accounts, copy `.env.example` to `.env` and follow [docs/OAUTH_SETUP.md](docs/OAUTH_SETUP.md).

> Behind a TLS-intercepting proxy, point npm's `cafile` and `NODE_EXTRA_CA_CERTS` at your organization's root certificates. Never disable `strict-ssl`.

## Before opening a pull request

Run the same checks as CI:

```bash
npm run typecheck
npm run lint
npm run format:check   # or: npm run format
npm test
npm run build
```

Lint **errors** fail CI. `react-hooks/exhaustive-deps` is a warning on purpose: many effects intentionally depend on a subset of values, so review each warning instead of adding every dependency.

## Branches and commits

- Branch from `main`; keep pull requests focused.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `refactor:`, `style:`, `test:`, `chore:`.
- Describe user-visible changes and how you verified them (screenshots or recordings for UI changes).

## Coding conventions

- **TypeScript strict**, path alias `@/` → `src/`. Import types explicitly (`import type { ReactNode } from 'react'`), don't use the `React.` namespace.
- **zustand v5 + `useShallow`**: never create new functions or objects inside a selector (infinite render loop). Select raw values and derive outside.
- **Fixed-position UI** (popovers, drag overlays) must be portaled to `document.body`; `.glass` panes use `backdrop-filter`, which becomes the containing block for fixed descendants.
- **Motion**: use the tokens in `src/lib/motion.ts` (`MOTION.snappy|sheet|gentle|pop`, `EASE`) and the matching CSS variables (`--motion-ease`, `--motion-snappy`). Never hard-code durations or bezier curves. Respect reduced motion.
- **Styling**: Tailwind v4 with design tokens from `src/index.css`; use the normal `rounded-*` classes (squircles are applied globally).
- **Provider-specific logic** stays inside `src/providers/*`. Prefer editing existing modules over adding abstractions.
- **Comments** state only what the code can't show, in one short line.
- **Tests**: pure logic (MIME, transforms, triage, utils) has Vitest tests next to the source (`*.test.ts`). Add tests when you change these modules.
- Pinned majors: TipTap **v2** (v3 has breaking API changes) and Vitest **v3**.

## Common tasks

**Add a theme palette**: add it to `PALETTES` in `src/lib/themes.ts`, add a light and a dark `[data-palette=…][data-mode=…]` block in `src/index.css` (`--wallpaper`, `--accent`, glass tints), and a `--chrome` color for each mode.

**Add a mail provider**: implement `MailProvider` (`src/providers/types.ts`), register it in `providerFor()` (`src/providers/index.ts`), add OAuth config in `src/auth/config.ts`, and add its API origin to the Tauri CSP `connect-src` in `src-tauri/tauri.conf.json`.

**Add a layout**: add it to `LAYOUTS` in `src/lib/layouts.ts`, create `src/features/<name>/`, and render it in `App.tsx` inside the main panel.

## Security

Read [docs/SECURITY.md](docs/SECURITY.md) before touching email rendering, MIME building, auth, tokens or AI prompts. Never log or display tokens or API keys. Report vulnerabilities privately as described there.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
