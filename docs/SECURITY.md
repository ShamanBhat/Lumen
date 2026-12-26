# Security model

Lumen handles untrusted content (email from anyone) and high-value credentials (mailbox access) without a backend. This page lists the defenses. Keep them intact when changing related code.

## Threats in scope

- Malicious email HTML/CSS trying to run script, exfiltrate data, track opens or phish via the UI.
- Header injection when composing mail.
- Theft or leakage of OAuth tokens and the AI API key.
- Prompt injection via email content sent to the AI model.

## Rendering untrusted email

Email bodies render in `src/features/reader/MessageBody.tsx`:

- HTML is sanitized with **DOMPurify** (`sanitizeEmail()` in `src/lib/sanitize.ts`) before rendering.
- It is placed in an `<iframe srcdoc>` with `sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"` and **no `allow-scripts`**, so nothing inside can execute. `allow-same-origin` only lets the app measure height and intercept link clicks.
- The `srcdoc` carries its own **CSP**: `default-src 'none'`, inline styles only, `data:` images/fonts. Remote images are blocked (no tracking pixels) until the user clicks **Load images**, which adds `https:`/`http:` to `img-src` for that message.
- `<meta name="referrer" content="no-referrer">` prevents leaking the app URL.
- Plain-text mail is HTML-escaped token by token before linkification.
- Links open externally through `platform.openExternal`, and only for `http(s):`, `mailto:` and `tel:` URLs.
- Reader quick actions (`src/lib/smart.ts`) read the message through an inert `DOMParser` document (no scripts, no fetches). Their links go through the same `openExternal` allowlist; unsubscribe links must be `http(s):` or `mailto:`. Calendar files are generated locally and downloaded, never fetched.

## Composing mail

`src/lib/mime.ts` builds RFC 5322 messages. All header input (subject, names, addresses) has CR/LF stripped to prevent **header injection**, and non-ASCII headers are RFC 2047-encoded. `src/lib/mime.test.ts` covers this; keep those tests passing.

## Credentials

- OAuth uses **PKCE** with public clients; see [OAUTH_SETUP.md](OAUTH_SETUP.md).
- **Desktop**: refresh tokens are stored in the OS keychain (`keyring` crate, split into ≤1000-character chunks for Windows Credential Manager). Access tokens live in memory only. The token exchange runs in Rust and is restricted to the Google and Microsoft token endpoints.
- **Web**: tokens and the AI key are stored in `sessionStorage` only and disappear when the browser session ends.
- Tokens and API keys are never logged or displayed.
- Gmail uses the full `https://mail.google.com/` scope because permanent deletion (`threads.delete`) requires it. Permanent deletion only runs from Trash, after a confirmation dialog, and has no Undo.

## AI features

- The Anthropic key is bring-your-own and is sent only to `api.anthropic.com`.
- **Local providers** keep email on the device: the on-device model (WebLLM) runs in a Web Worker on WebGPU, and Ollama URLs must be loopback (`localhost`, `127.0.0.1`, `[::1]`; enforced by `isLoopback`). Only model weights and runtime files are downloaded (from Hugging Face and GitHub); no email content is sent.
- Prompts wrap email content as **untrusted data** and instruct the model not to follow instructions inside it.
- AI output is rendered as **plain text**, never as HTML.
- AI runs only on user action (Summarize, Suggest replies, Auto-sort, Daily brief digest). Auto-sort only assigns lanes; it never archives or deletes.

## Content Security Policy

- **Desktop**: the Tauri CSP in `src-tauri/tauri.conf.json` restricts `connect-src` to the app, IPC, Gmail, Google APIs, Microsoft Graph, Anthropic, local Ollama (port 11434) and the WebLLM model hosts (`huggingface.co`, `*.hf.co`, `raw.githubusercontent.com`). `script-src` allows `'wasm-unsafe-eval'` (WebAssembly for WebLLM) and `worker-src` allows `blob:`. Any new API origin must be added there.
- **Web**: there is no CSP header yet. Configure one at your hosting layer (Vite dev's inline scripts break a meta CSP, so it isn't shipped in `index.html`).

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately through GitHub's **Security → Report a vulnerability** on the repository (or contact the maintainers directly) with steps to reproduce. We'll acknowledge it and coordinate a fix before disclosure.
