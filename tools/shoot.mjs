// Headless screenshot helper (dev only).
// usage: node tools/shoot.mjs <out.png> [query] [width] [height] [waitMs]
//        SG_BASE=http://127.0.0.1:4173/ overrides the server; PLAYWRIGHT_MODULE overrides the import.
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/sivap/projects/signal-trail/node_modules/playwright/index.mjs'));
}

const out = process.argv[2] || '/tmp/opencode/shot.png';
const query = process.argv[3] || 'shot=1';
const width = Number(process.argv[4] || 1280);
const height = Number(process.argv[5] || 720);
const waitMs = Number(process.argv[6] || 2500);

const browser = await chromium.launch({
  args: [
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-gpu-vsync',
  ],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

const url = `${process.env.SG_BASE || 'http://127.0.0.1:5173/'}?${query}`;
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
try {
  await page.waitForFunction(() => window.__game && window.__game.ready === true, null, { timeout: 120000 });
} catch (e) {
  logs.push('[shoot] ready timeout');
}
await page.waitForTimeout(waitMs);
await page.screenshot({ path: out });
const info = await page.evaluate(() => {
  const g = window.__game;
  if (!g) return null;
  return {
    simTime: g.sim.time,
    prayer: g.sim.prayer,
    praying: g.villagers.prayingCount,
    states: g.villagers.villagers.map((v) => v.state),
    calls: g.renderer.info.render.calls,
    tris: g.renderer.info.render.triangles,
  };
});
console.log(JSON.stringify(info));
if (logs.length) console.log(logs.slice(0, 20).join('\n'));
await browser.close();
