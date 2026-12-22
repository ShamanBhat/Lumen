# OAuth setup

Lumen is a public OAuth client: there is no backend and no confidential secret. Users sign in through the system browser with **PKCE**. You need to register your own client IDs with Google and/or Microsoft and put them in `.env` (copy from `.env.example`).

| Variable                            | Used by                | Where to get it                                                               |
| ----------------------------------- | ---------------------- | ----------------------------------------------------------------------------- |
| `VITE_GOOGLE_WEB_CLIENT_ID`         | Web build, Gmail       | Google Cloud → OAuth client "Web application"                                 |
| `VITE_GOOGLE_DESKTOP_CLIENT_ID`     | Desktop build, Gmail   | Google Cloud → OAuth client "Desktop app"                                     |
| `VITE_GOOGLE_DESKTOP_CLIENT_SECRET` | Desktop build, Gmail   | Same desktop client (Google treats installed-app secrets as non-confidential) |
| `VITE_MS_CLIENT_ID`                 | Web + desktop, Outlook | Microsoft Entra → App registration                                            |

Restart `npm run dev` after editing `.env`. Sign-in buttons stay disabled ("Not configured") until the relevant ID is set.

## Google (Gmail)

1. In the [Google Cloud Console](https://console.cloud.google.com/), create or select a project.
2. **APIs & Services → Library**: enable the **Gmail API**.
3. **OAuth consent screen**:
   - User type **External** (or Internal for a Workspace-only app).
   - Add scopes: `openid`, `email`, `profile`, `https://mail.google.com/` (needed to permanently delete mail from Trash).
   - While the app is in **Testing**, add every account you'll use under **Test users** (max 100). Users will see an "unverified app" warning.
4. **Credentials → Create credentials → OAuth client ID**:
   - **Web application** (web build): add the authorized JavaScript origin `http://localhost:1420` and the redirect URI `http://localhost:1420/auth/callback`. Copy the client ID to `VITE_GOOGLE_WEB_CLIENT_ID`.
   - **Desktop app** (Tauri build): no redirect URI needed (Google allows any `http://127.0.0.1:<port>` loopback). Copy the client ID and secret to `VITE_GOOGLE_DESKTOP_CLIENT_ID` / `VITE_GOOGLE_DESKTOP_CLIENT_SECRET`.
5. For production hosting, add your real origin and `https://<host>/auth/callback` to the web client.

> `https://mail.google.com/` is a **restricted scope**. Accounts connected with the older `gmail.modify` scope must reconnect before Delete forever works. Publishing beyond 100 test users requires Google's OAuth verification and a third-party security assessment.

## Microsoft (Outlook / Microsoft 365)

1. In the [Microsoft Entra admin center](https://entra.microsoft.com/) go to **App registrations → New registration**.
2. **Supported account types**: "Accounts in any organizational directory and personal Microsoft accounts".
3. **Authentication → Add a platform**:
   - **Single-page application**: redirect URI `http://localhost:1420/auth/callback` (plus your production URL).
   - **Mobile and desktop applications**: redirect URI `http://localhost` (used by the Tauri loopback flow).
4. **API permissions → Microsoft Graph → Delegated**: `openid`, `profile`, `email`, `offline_access`, `User.Read`, `Mail.ReadWrite`, `Mail.Send`.
5. Copy the **Application (client) ID** to `VITE_MS_CLIENT_ID`. No client secret is needed.

> Organization tenants may require admin consent for unverified multi-tenant apps.

## How sign-in works

|                      | Web                                                               | Desktop (Tauri)                                                                                |
| -------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Redirect             | Popup → `/auth/callback`, result sent back via `BroadcastChannel` | Loopback server via `tauri-plugin-oauth` (`127.0.0.1` for Google, `localhost` for Microsoft)   |
| Token exchange       | In the browser                                                    | In Rust (`oauth_token` command, limited to the Google and Microsoft token endpoints)           |
| Google refresh token | **None** (implicit flow): reconnect about every hour              | Yes                                                                                            |
| Token storage        | `sessionStorage` (cleared with the browser session)               | Refresh token in the OS keychain (chunked for the Windows size limit); access tokens in memory |

When a token can't be refreshed, the account is flagged and the UI shows **Reconnect**.
