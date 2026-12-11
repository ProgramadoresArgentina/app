// Renderiza las capturas de Google Play desde screens.html.
// Uso (desde app/, que tiene playwright instalado):
//   node ../store/google-play/mock/render.mjs
// Salida: store/google-play/screenshots/phone/*.png (1080×1920) y
//         store/google-play/graphics/feature-graphic.png (1024×500).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// playwright vive en las dependencias de app/.
const { chromium } = createRequire(join(here, '..', '..', '..', 'app', 'package.json'))('playwright');
const root = join(here, '..');
const glyphs = JSON.parse(readFileSync(join(here, 'fonts', 'Ionicons.json'), 'utf8'));

const browser = await chromium.launch();

async function open(scale) {
  const page = await browser.newPage({ deviceScaleFactor: scale, viewport: { width: 1200, height: 900 } });
  await page.goto(pathToFileURL(join(here, 'screens.html')).href);
  await page.evaluate((map) => {
    for (const el of document.querySelectorAll('i[data-i]')) {
      const cp = map[el.getAttribute('data-i')];
      if (cp) el.textContent = String.fromCodePoint(cp);
    }
  }, glyphs);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  return page;
}

const phone = await open(3);
const ids = await phone.$$eval('section.screen', (els) => els.map((e) => e.id));
for (const id of ids) {
  await phone.locator(`[id="${id}"]`).screenshot({ path: join(root, 'screenshots', 'phone', `${id}.png`) });
  console.log('screenshot', id);
}

const fg = await open(1);
await fg.locator('#feature-graphic').screenshot({ path: join(root, 'graphics', 'feature-graphic.png') });
console.log('feature-graphic');

await browser.close();
