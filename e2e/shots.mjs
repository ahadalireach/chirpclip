// Pictures of every screen, to look over by eye after a change to the interface:
// start, editor (words and look), in light and dark, on a desktop and on a phone.
//   node e2e/shots.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const folder = join(out, 'shots');
mkdirSync(folder, { recursive: true });
const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1440, height: 900 } });
const { page } = browser;
const shot = (name) => page.screenshot({ path: join(folder, `${name}.png`) });
/** Scrolls down the whole page and back, so the parts that come in when they are reached are all there. */
const walk = async () => {
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < tall; y += 500) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(700);
};

try {
  // The site is light only (the dark colours exist in the stylesheet but nothing turns them on).
  for (const scheme of ['light']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(site.url);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(3500);
    await shot(`${scheme}-1-start`);
    // The whole first page, with everything under the tool.
    await walk();
    await page.screenshot({ path: join(folder, `${scheme}-0-landing.png`), fullPage: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.getByTestId('sample').click();
    await page.getByTestId('export').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(900);
    await page.getByTestId('line').nth(2).hover();
    await shot(`${scheme}-2-words`);
    await page.getByTestId('tab-look').click();
    await page.waitForTimeout(500);
    await shot(`${scheme}-3-look`);
    await page.getByTestId('look-stage').click();
    await page.getByTestId('size-wide').click();
    await page.waitForTimeout(500);
    await shot(`${scheme}-4-look-stage-wide`);
    await page.getByTestId('size-vertical').click();
    await page.getByTestId('look-night').click();
    await page.getByTestId('caller-mascot').click();
    await page.waitForTimeout(900);
    await page.getByTestId('caller-mascot').scrollIntoViewIfNeeded();
    await shot(`${scheme}-5-two-mascots`);
    await page.getByTestId('look-stage').click();
    await page.waitForTimeout(400);
    await shot(`${scheme}-6-two-mascots-stage`);
    if (scheme === 'light') {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(folder, 'phone-2-editor.png'), fullPage: true });
      await page.goto(site.url);
      await page.waitForTimeout(3000);
      await page.screenshot({ path: join(folder, 'phone-0-top.png') });
      await walk();
      await page.screenshot({ path: join(folder, 'phone-1-start.png'), fullPage: true });
    }
  }
  await page.evaluate(() => localStorage.clear());
  console.log(browser.errors.length ? `Errors on the page:\n${browser.errors.join('\n')}` : 'No errors on the page.');
  console.log(`Pictures in ${folder}`);
} finally {
  await browser.close();
  await site.close();
}
