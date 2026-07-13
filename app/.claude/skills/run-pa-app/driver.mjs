/**
 * Driver for Programadores Argentina — Expo web preview.
 *
 * Usage (from app/):
 *   node .claude/skills/run-pa-app/driver.mjs build
 *   node .claude/skills/run-pa-app/driver.mjs serve [port]    # default 5052
 *   node .claude/skills/run-pa-app/driver.mjs screenshot [url] [outfile]
 *   node .claude/skills/run-pa-app/driver.mjs type
 *
 * Prereqs: npm install react-dom react-native-web playwright --legacy-peer-deps
 *          npx playwright install chromium
 */

import { chromium } from "playwright";
import { execSync, spawn } from "child_process";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dir = path.dirname(fileURLToPath(import.meta.url));
// Skill lives at app/.claude/skills/run-pa-app/ — 3 levels up is app/
const APP_ROOT = path.resolve(__dir, "../../..");
const BUILD_DIR = path.join(APP_ROOT, "dist-web");

const [, , cmd = "screenshot", ...args] = process.argv;

// ── type check ──────────────────────────────────────────────────────────────
if (cmd === "type") {
  console.log("Running tsc --noEmit …");
  try {
    execSync("npx tsc --noEmit", { cwd: APP_ROOT, stdio: "inherit" });
    console.log("Type check passed.");
    process.exit(0);
  } catch (e) {
    process.exit(e.status ?? 1);
  }
}

// ── build ────────────────────────────────────────────────────────────────────
if (cmd === "build") {
  console.log("Building Expo web export …");
  execSync(
    `npx expo export --platform web --output-dir "${BUILD_DIR}"`,
    { cwd: APP_ROOT, stdio: "inherit" }
  );
  console.log(`Built to ${BUILD_DIR}`);
  process.exit(0);
}

// ── serve ────────────────────────────────────────────────────────────────────
if (cmd === "serve") {
  const port = Number(args[0] ?? 8081);
  startServer(BUILD_DIR, port);
  console.log(`Serving ${BUILD_DIR} on http://localhost:${port}`);
  // keep alive
  await new Promise(() => {});
}

// ── screenshot ───────────────────────────────────────────────────────────────
if (cmd === "screenshot") {
  const url  = args[0] ?? "http://localhost:8081";
  const out  = args[1] ?? path.join(__dir, "screenshot-latest.png");

  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-gpu", "--no-sandbox"],
  });
  const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  page.on("pageerror", (e) => process.stderr.write(`[JS error] ${e.message}\n`));

  console.log(`→ ${url}`);
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });

  // Dismiss Expo error overlay if present
  const dismiss = page.locator("text=Dismiss");
  if (await dismiss.isVisible({ timeout: 2000 }).catch(() => false)) {
    await dismiss.click();
    await page.waitForTimeout(500);
  }

  // Wait for visible content
  await page.waitForFunction(
    () => document.body.innerText.trim().length > 30,
    { timeout: 15_000 }
  ).catch(() => {});

  await page.screenshot({ path: out });
  console.log(`Screenshot → ${out}`);
  await browser.close();
  process.exit(0);
}

console.error(`Unknown command: ${cmd}`);
process.exit(1);

// ── helpers ──────────────────────────────────────────────────────────────────
function startServer(root, port) {
  const MIME = {
    ".html": "text/html", ".js": "application/javascript",
    ".mjs": "application/javascript", ".css": "text/css",
    ".wasm": "application/wasm", ".ttf": "font/ttf",
    ".png": "image/png", ".json": "application/json",
  };
  http.createServer((req, res) => {
    // SharedArrayBuffer requires cross-origin isolation
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    let filePath = path.join(root, req.url === "/" ? "index.html" : req.url);
    if (!fs.existsSync(filePath)) filePath = path.join(root, "index.html");
    const ext = path.extname(filePath);
    res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream");
    try { fs.createReadStream(filePath).pipe(res); } catch { res.end(); }
  }).listen(port);
}
