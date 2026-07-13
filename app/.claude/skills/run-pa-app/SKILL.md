---
name: run-pa-app
description: Run, build, screenshot, or typecheck the Programadores Argentina Expo app. Use when asked to start the app, take a screenshot, verify a UI change, check types, or run the web preview.
---

# run-pa-app

React Native / Expo app (mobile-first, `expo-router`). For agents the primary paths are web export + Playwright screenshot and TypeScript type checking. Full UI verification requires a physical device or Android emulator.

Driver: `app/.claude/skills/run-pa-app/driver.mjs`
Serves from: `app/dist-web/` (web export)

---

## Prerequisites (run once)

```bash
cd app
npm install react-dom react-native-web playwright --legacy-peer-deps
npx playwright install chromium
```

---

## Build (web export)

```bash
cd app
npx expo export --platform web --output-dir dist-web
```

Bundles in ~60s. Output: `app/dist-web/`.

---

## Run (agent path)

**Step 1 — serve** (terminal A):
```bash
cd app
node .claude/skills/run-pa-app/driver.mjs serve
```

**Step 2 — screenshot** (terminal B):
```bash
cd app
node .claude/skills/run-pa-app/driver.mjs screenshot http://localhost:8081 .claude/skills/run-pa-app/screenshot-latest.png
```

The screenshot lands at `app/.claude/skills/run-pa-app/screenshot-latest.png`.
At startup the app shows the **auth screen** (SMS OTP login via Supabase native phone auth) since no session is stored.

**Type check only** (no build needed):
```bash
cd app
node .claude/skills/run-pa-app/driver.mjs type
```
Exits 0 if clean, non-zero with errors printed to stdout.

> **Known pre-existing type errors (3):**
> `Composer.tsx:285`, `VoiceRecorder.tsx:86`, `media.ts:65` — `'size' does not exist in type 'InfoOptions'`.
> These are present before any changes; don't count them as regressions.

---

## Run (human path)

```bash
cd app
npx expo start
```

Prints a QR code; scan with Expo Go on a physical device. Requires `app/.env` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

---

## Gotchas

- **`expo-sqlite` web worker needs `SharedArrayBuffer`** — requires `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` headers. The driver's built-in server (`serve` command) sends these. A plain `npx serve` or `python -m http.server` will show a blank screen with "Sync operation timeout".

- **`expo-secure-store` has no web implementation** — `supabase.ts` falls back to `localStorage` when `Platform.OS === 'web'`. This is intentional; the web preview is not a production path.

- **`expo-sqlite` web mode is disabled** — `db.ts` returns null / empty arrays on web (`Platform.OS === 'web'` guard). The offline cache is mobile-only. The web preview runs online-only.

- **`"web"` must be in `app.json` platforms** — the repo now includes it. If it was removed, add it back: `"platforms": ["ios", "android", "web"]`.

- **`metro.config.js` is required** — adds `.wasm` to Metro's `assetExts`. Without it, `expo-sqlite`'s worker wasm file won't bundle.

- **`react-dom` + `react-native-web` are not in `package.json`** — installed with `--legacy-peer-deps` for web-only use; not needed for mobile builds.

- **No `Supabase URL` in env = crash at boot** — web preview also needs an `.env` file in `app/` with valid Supabase credentials (can point to local `supabase start`).

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Blank screen, no errors | Missing COOP/COEP headers — use driver's `serve` command, not a plain file server |
| "SharedArrayBuffer is not defined" | Same — needs headers |
| "Sync operation timeout" | Driver's `serve` command needed; or missing headers |
| Build fails: "web not in platforms" | Add `"web"` to `app.json` platforms array |
| Build fails: missing `react-dom` | `npm install react-dom react-native-web --legacy-peer-deps` |
| `playwright` not found | `npm install playwright --legacy-peer-deps && npx playwright install chromium` |
| Screenshot is blank (2-3 KB file) | Server not running on that port; check `node serve` is alive |
