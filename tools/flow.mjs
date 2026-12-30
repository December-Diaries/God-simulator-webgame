// Full-flow check (dev only): veil -> Enter -> intro fly-in -> HUD -> prayer wave.
// Needs Playwright + Chromium; PLAYWRIGHT_MODULE overrides the import, SG_BASE the URL.
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/sivap/projects/signal-trail/node_modules/playwright/index.mjs'));
}

const tag = process.argv[2] || 'flow';
const browser = await chromium.launch({
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `/tmp/opencode/${tag}_veil.png` });
console.log('veil shot done');
await page.click('#enter');
await page.waitForTimeout(9000);
// pin the camera for the screenshot (headless frames are slow, so the fly-in is still mid-way)
await page.evaluate(() => { const g = window.__game; g.sim.introActive = false; g.setView(0.34, 0.22, 15); });
await page.waitForTimeout(5000);
await page.screenshot({ path: `/tmp/opencode/${tag}_entered.png`, timeout: 90000 });
const st = await page.evaluate(() => {
  const g = window.__game;
  return {
    simTime: +g.sim.time.toFixed(2),
    introActive: g.sim.introActive,
    soundState: g.sound.ctx ? g.sound.ctx.state : 'none',
    soundStarted: g.sound.started,
    prayer: +g.sim.prayer.toFixed(2),
    praying: g.villagers.prayingCount,
    states: g.villagers.villagers.map((v) => v.state),
    hudVisible: document.getElementById('hud').classList.contains('visible'),
  };
});
console.log(JSON.stringify(st));
// fast-forward into a prayer wave and let a few frames render
await page.evaluate(() => {
  const g = window.__game;
  g.sim.introActive = false;
  g.setView(0.34, 0.22, 15);
  g.startWave();
  g.advance(9);
});
await page.waitForTimeout(6000);
await page.screenshot({ path: `/tmp/opencode/${tag}_prayer.png`, timeout: 90000 });
const st2 = await page.evaluate(() => {
  const g = window.__game;
  return { simTime: +g.sim.time.toFixed(2), prayer: +g.sim.prayer.toFixed(2), praying: g.villagers.prayingCount, note: document.getElementById('prayer-note').className };
});
console.log(JSON.stringify(st2));
if (logs.length) console.log(logs.slice(0, 20).join('\n'));
await browser.close();
