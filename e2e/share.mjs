// Makes the pictures that go with the site: the share picture (shown when the link is posted) and the icons.
// The share picture holds a real frame of the sample call, so it shows what the tool makes.
//   node e2e/share.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, root, startSite } from './lib.mjs';

const pub = join(root, 'site', 'public');
const folder = join(out, 'share');
mkdirSync(folder, { recursive: true });

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1200, height: 630 } });
const { page } = browser;
const frame = async (template, format, time, scale) => {
  await page.goto(`${site.url}preview.html?template=${template}&format=${format}&watermark=0&scale=${scale}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  if ((await page.evaluate(() => document.body.dataset.ready)) !== '1') throw new Error('preview failed: ' + (await page.textContent('#note')));
  return page.evaluate((t) => window.chirp.png(t), time);
};

try {
  // The moment the caller says their name: the bar over it is on screen.
  const stage = await frame('stage', 'vertical', 8.6, 0.5);
  const paper = await frame('paper', 'square', 14.2, 0.5);

  await page.goto(`${site.url}preview.html`);
  await page.setContent(`<!doctype html>
<html><head><style>
  @font-face { font-family: 'Space Grotesk'; src: url('/fonts/space-grotesk.woff2') format('woff2'); font-weight: 300 700; }
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(70% 90% at 30% 0%, #fdeadb 0%, #fbf9f5 70%); color: #2a1f1a; font-family: 'Space Grotesk', sans-serif; position: relative; }
  .text { position: absolute; left: 72px; top: 64px; width: 600px; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 32px; font-weight: 600; letter-spacing: -0.02em; }
  .brand svg { width: 50px; height: 50px; }
  h1 { margin-top: 50px; white-space: nowrap; font-size: 76px; line-height: 1.02; font-weight: 500; letter-spacing: -0.04em; }
  h1 span { color: #dd5a22; }
  p { margin-top: 28px; font-size: 28px; line-height: 1.35; color: #55534b; max-width: 540px; }
  .foot { position: absolute; left: 72px; bottom: 58px; font-size: 22px; color: #6f6259; display: flex; align-items: center; gap: 12px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #dd5a22; }
  .phone { position: absolute; right: 84px; top: 46px; width: 322px; padding: 10px; border-radius: 34px; background: #0c0c0b; box-shadow: 0 30px 60px rgba(34, 33, 28, 0.28); transform: rotate(3deg); }
  .phone img { display: block; width: 100%; border-radius: 25px; }
  .card { position: absolute; right: 336px; top: 304px; width: 204px; padding: 7px; border-radius: 20px; background: #fff; border: 1px solid #dad8d1; box-shadow: 0 22px 44px rgba(34, 33, 28, 0.2); transform: rotate(-5deg); }
  .card img { display: block; width: 100%; border-radius: 14px; }
</style></head><body>
  <div class="text">
    <div class="brand">${readFileSync(join(pub, 'favicon.svg'), 'utf8')}Chirpclip</div>
    <h1>Turn a voice agent<br>call into a<br><span>demo clip.</span></h1>
  </div>
  <div class="foot"><span class="dot"></span>Captions word by word. Names and numbers bleeped.</div>
  <div class="card"><img src="${paper}"></div>
  <div class="phone"><img src="${stage}"></div>
</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(pub, 'share.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log('share picture: site/public/share.png');

  // The icons: the mark as a picture, for the browsers and phones that do not take the drawn one.
  // A phone rounds the corners itself, so its icon fills the whole square.
  const drawn = readFileSync(join(pub, 'favicon.svg'), 'utf8');
  // The tile already has the smooth corners of an app icon. A phone rounds the corners itself, so its icon gets a full square and no rim.
  const mark = (size, round) => {
    const full = round ? drawn : drawn.replace(/<path id="tile" d="[^"]*"/, '<path id="tile" d="M0 0H64V64H0Z"').replace(/<path id="rim"[^>]*>/, '');
    return `<!doctype html><html><body style="margin:0;background:transparent">${full.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`;
  };
  for (const [name, size, round] of [
    ['favicon-48.png', 48, 15],
    ['apple-touch-icon.png', 180, 0],
  ]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(mark(size, round));
    await page.screenshot({ path: join(pub, name), clip: { x: 0, y: 0, width: size, height: size }, omitBackground: true });
    console.log('icon: site/public/' + name);
  }
  writeFileSync(join(folder, 'made.txt'), new Date().toISOString());
} finally {
  await browser.close();
  await site.close();
}
