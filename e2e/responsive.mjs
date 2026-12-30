// The responsive check: the first page and the editor (Words, Look, the full view) on thirteen screens, from a
// small phone to a large monitor, and two phones held sideways. At each width nothing may stick out of the window sideways, no control may be
// wider than the room it has, and no text of a button or a label may be cut. Pictures of each go to .out/responsive.
//   node e2e/responsive.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const folder = join(out, 'responsive');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};
// Width and height of the window. The last two are phones held sideways.
const SCREENS = [[320, 640], [360, 780], [390, 844], [430, 932], [600, 860], [768, 1024], [834, 1112], [1024, 768], [1280, 800], [1440, 900], [1920, 1080], [740, 360], [915, 412]];

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1280, height: 800 } });
const { page } = browser;

/** What is wrong with the layout right now: a list of plain sentences, empty when all is well. */
const faults = () =>
  page.evaluate(() => {
    const wrong = [];
    const wide = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > wide + 1) wrong.push(`the page is ${document.documentElement.scrollWidth - wide} px wider than the window`);
    const name = (el) => el.dataset.testid || el.getAttribute('aria-label') || (el.textContent ?? '').trim().slice(0, 30) || el.tagName.toLowerCase();
    const shown = (el) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    // Nothing that can be used sticks out of the window.
    for (const el of document.querySelectorAll('button, a, input, select, label, canvas, [role=group], [role=tablist], header > div')) {
      if (!shown(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.right > wide + 1 || box.left < -1) wrong.push(`"${name(el)}" sticks out (${Math.round(box.left)} to ${Math.round(box.right)} of ${wide})`);
    }
    // No row of choices, and no bar, holds more than fits in it.
    for (const el of document.querySelectorAll('[role=group], [role=tablist], header > div')) {
      if (shown(el) && el.scrollWidth > el.clientWidth + 1) wrong.push(`"${name(el)}" holds ${el.scrollWidth - el.clientWidth} px more than fits`);
    }
    // No button or label has its text cut.
    for (const el of document.querySelectorAll('button, label, [role=tab]')) {
      const style = getComputedStyle(el);
      // A place that ends its text with three dots on purpose is not a fault.
      // Nor is a link that only a screen reader sees until it has the focus.
      if (!shown(el) || el.clientWidth < 8 || style.display === 'inline' || style.textOverflow === 'ellipsis') continue;
      if (el.scrollWidth > el.clientWidth + 2) wrong.push(`the text of "${name(el)}" does not fit (${el.scrollWidth} in ${el.clientWidth})`);
    }
    return [...new Set(wrong)].slice(0, 12);
  });

try {
  await page.goto(site.url);
  await page.evaluate(() => localStorage.clear());
  for (const [width, height] of SCREENS) {
    const tag = `${width}x${height}`;
    console.log(`\n${width} × ${height}`);
    await page.setViewportSize({ width, height });
    await page.goto(site.url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    // Walk down the page so every part has come in, then judge it.
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < tall; y += 600) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(90);
    }
    let found = await faults();
    check(found.length === 0, 'the first page fits', found.join('; '));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(folder, `${tag}-1-home.png`), fullPage: width <= 430 });

    await page.getByTestId('sample').click();
    await page.getByTestId('export').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(700);
    found = await faults();
    check(found.length === 0, 'the editor with the words fits', found.join('; '));
    await page.screenshot({ path: join(folder, `${tag}-2-words.png`) });

    await page.getByTestId('tab-look').click();
    await page.waitForTimeout(500);
    found = await faults();
    check(found.length === 0, 'the Look tab fits', found.join('; '));
    await page.screenshot({ path: join(folder, `${tag}-3-look.png`), fullPage: true });
    for (const size of ['wide', 'square', 'vertical']) {
      await page.getByTestId(`size-${size}`).click();
      await page.waitForTimeout(250);
      const box = await page.getByTestId('preview').boundingBox();
      const room = await page.evaluate(() => document.documentElement.clientWidth);
      if (!(box && box.x >= -1 && box.x + box.width <= room + 1 && box.width > 100)) check(false, `the ${size} preview fits`, box ? `${Math.round(box.x)} to ${Math.round(box.x + box.width)} of ${room}` : 'not there');
    }
    check((await faults()).length === 0, 'and so do all three sizes of the preview');

    await page.getByTestId('view-full').click();
    await page.waitForTimeout(350);
    const view = await page.getByTestId('preview').boundingBox();
    const win = page.viewportSize();
    found = await faults();
    check(view && view.x >= 0 && view.y >= 0 && view.x + view.width <= win.width + 1 && view.y + view.height <= win.height + 1 && found.length === 0, 'the full view fits in the window', `${Math.round(view.width)}×${Math.round(view.height)} in ${win.width}×${win.height}${found.length ? '; ' + found.join('; ') : ''}`);
    await page.screenshot({ path: join(folder, `${tag}-4-full.png`) });
    await page.keyboard.press('Escape');
    await page.evaluate(() => localStorage.clear());
  }
  const stray = browser.errors.filter((e) => !/404/.test(e));
  check(stray.length === 0, 'no errors on the page', stray.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} check(s) failed. Pictures in ${folder}` : `\nAll checks passed. Pictures in ${folder}`);
process.exit(failed ? 1 : 0);
