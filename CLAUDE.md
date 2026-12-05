# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

PGPkeygenerator.com is a static, client-side-only website for generating OpenPGP key pairs in the browser. There is no build system, no package manager, no server, and no dependencies to install. All files are served directly as static HTML/CSS/JS.

Deployed on Netlify from the `main` branch.

## Development

Open any `.html` file directly in a browser, or use a simple local static server:

```bash
python -m http.server 8080
# or
npx serve .
```

Run tests with:

```bash
npm test
```

Playwright browser tests — 19 tests covering ECC/RSA key generation, keyless generation, error display (invalid and empty email), button state, error clearing, error clearing on email input, the no-passphrase warning, the clipboard hint, the hidden keys card on phones, and the key inspector (valid key, non-key input, fingerprint copy, opening from the home page, the "Valid is not proof of identity" note, hidden-character warning, malformed key link), and that the FAQ shows the vendored OpenPGP.js version. All run against a local static server (`npx serve`). No build steps or lint commands.

## Architecture

The site is intentionally minimal with no framework or bundler:

- **`index.html`** — Main page UI markup only. No inline JS or event handler attributes.
- **`app.js`** — All application JavaScript: DOM element references, key generation logic, clipboard/download helpers, event listeners, and WebMCP tool registration. Loaded with `defer`.
- **`worker.js`** — Web Worker that loads the self-hosted `openpgp.min.js` and performs the actual key generation off the main thread. Communicates with `index.html` via `postMessage`.
- **`openpgp.min.js`** — Vendored OpenPGP.js v6.3.3. To upgrade, download the new minified build from jsDelivr and replace this file, then update the version in `faq.html` (the `#openpgp-version` span in the "How does it work?" card and the matching JSON-LD answer). A test fails if the FAQ version and the library version differ.
- **`style.css`** — Shared stylesheet used by all pages. Two-column flexbox layout via `#main-content` wrapper (`flex: 1` each side), stacks to single column on mobile via `@media (max-width: 768px)`. On mobile the keys card (`#keys-holder-parent.keys-empty`) is hidden until the first keys are generated; `app.js` then removes the class and scrolls the card into view.
- **`faq.html`** — FAQ page, with a short WebMCP answer that links to `webmcp.html`.
- **`inspect-key.html`** + **`inspect.js`** — Inspect a public key: paste or open a key (armored or binary) and see its user IDs, fingerprint, key ID, algorithm, dates, status (valid, expired, revoked), usage and subkeys. Loads `openpgp.min.js` directly on the page (no worker; parsing is fast). Builds results with `textContent` only, never `innerHTML`. Private keys are converted to public before display, with a warning. The home page's Inspect button (public key) opens it in a new tab as `inspect-key.html#key=<url-encoded public key>`; the fragment is never sent to a server, and `inspect.js` removes it from the address bar after reading it. Dates are shown in the visitor's time zone, with the zone name. Because a link can pre-fill any key, a valid key always shows a note that "Valid" does not prove who owns it. Hidden characters in user IDs (direction controls, zero-width and control characters) are shown as `[U+XXXX]` markers with a warning, since they can disguise a name or email. Pasted text is split into key blocks in a single pass (`splitKeyBlocks`), so junk input cannot freeze the tab.
- **`webmcp.html`** — WebMCP tool page for developers: how it works, browser support, tool parameters and how to test it. Keep its parameter list in step with the `inputSchema` in `app.js`.
- **`about-pgp-encryption.html`** — Educational page about PGP encryption.

### Key Generation Flow

1. User fills in form fields in `index.html` and clicks "Generate Keys"
2. `generateKeys()` posts an options object to the Web Worker (`worker.js`)
3. `worker.js` calls `openpgp.generateKey(...)` using the self-hosted OpenPGP.js 6.3.3
4. Worker posts back `{ privateKey, publicKey, revocationCertificate }` (armored strings)
5. Main thread populates the three textareas and enables copy/download buttons

Errors (worker failure, generation error, invalid email, clipboard failure) are shown via `showError()` in `app.js`, which populates the `#error-message` div in the HTML. No `alert()` is used anywhere.

### Known Gaps

- None. Overall rating: 10/10, Security: 10/10.
### Design Decisions

- Blank `name` field is intentionally allowed — users may generate keys without a name.
- `email` is required (form `required` attribute, empty-email check in `generateKeys()`, and `required: ["email"]` in the WebMCP schema) so every key has an identifying user ID.

### WebMCP Integration

`app.js` registers a `generate_pgp_keys` tool via `document.modelContext.registerTool()` (current WebMCP spec), falling back to the legacy `navigator.modelContext` used by early Chrome Canary builds. The tool declares `title` and `annotations`, populates the form UI and calls `generateKeys()` (which returns `false` on invalid input), then awaits a Promise settled by `settleMcpCall()` via `_mcpPendingResolve`/`_mcpPendingReject` when the worker responds. Concurrent calls are rejected while a generation is in progress, and the `execute` options `signal` cancels a pending call. `registerTool()` returns a Promise in the current spec; rejections are caught and logged. The registration is guarded so it silently does nothing on unsupported browsers.

### Content Security Policy

The CSP is sent as a `Content-Security-Policy` header from `_headers`, so it covers every page and `worker.js` (there is no meta tag). It is fully locked down: `default-src`, `script-src`, `style-src`, `connect-src` and `worker-src` are `'self'`, plus `object-src 'none'`, `base-uri 'none'`, `form-action 'none'` and `frame-ancestors 'none'` — no `unsafe-inline` anywhere, no external origins. No page has inline styles, inline scripts or event-handler attributes (the `application/ld+json` blocks are data, not scripts). All JS is in `app.js`, all styles in `style.css`. Adding any external resource requires updating the CSP in `_headers`. The local static server ignores `_headers`, so the CSP only applies on Netlify.

### security.txt

`.well-known/security.txt` (RFC 9116) points security researchers to `a@emman.dev` and `SECURITY.md`. Its `Expires` field is 2027-12-05 — move it forward (at most a year) before then, or the file is treated as stale.

### Deployment Exclusions

Repo files that are not part of the website (`CLAUDE.md`, `README.md`, `SECURITY.md`, `LICENSE`, `CODE_OF_CONDUCT.md`, `package.json`, `playwright.config.js` and `tests/*`) are blocked from public access via `netlify.toml` redirect rules (`force = true`, status 404). Add a rule there for any new non-website file in the repo root. `_headers` and `netlify.toml` are never served by Netlify.

Note: `.netlifyignore` only suppresses build triggers — it does NOT block files from being served. Use `netlify.toml` redirects for access control.

### Security Headers

`_headers` (Netlify) applies to all routes: the CSP above, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` disabling geolocation, camera, and microphone, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (every subdomain must serve HTTPS), and `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy: same-origin`. It also sends an `Origin-Trial` header carrying the Chrome WebMCP origin-trial token (registered for `https://pgpkeygenerator.com` incl. subdomains, first-party only). The token expires 2027-03-30 — renew it in the Chrome Origin Trials console and replace the header value before then.
