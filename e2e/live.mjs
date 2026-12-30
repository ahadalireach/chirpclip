// The live check: the site as visitors get it, at its real address. Short on purpose; the full checks run on the build.
//   node e2e/live.mjs [address]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out } from './lib.mjs';

const url = process.argv[2] ?? 'https://chirpclip.pages.dev/';
const folder = join(out, 'live');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};

const browser = await openBrowser({ viewport: { width: 1440, height: 900 } });
const { page } = browser;
try {
  const answer = await page.goto(url, { waitUntil: 'networkidle' });
  check(answer?.status() === 200, 'the address answers', String(answer?.status()));
  check(/Chirpclip/.test(await page.title()), 'the page has its title', await page.title());
  check(await page.evaluate(() => crossOriginIsolated), 'the page is isolated, so the speech model can use every core');
  await page.screenshot({ path: join(folder, 'home.png') });

  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 90_000 });
  check(true, 'the sample call opens in the editor');
  const mark = await page.getByTestId('pro-line').count();
  check(mark === 1, 'the Pro line is there');
  await page.getByTestId('pro-line').getByRole('button').first().click();
  const buy = await page.getByTestId('pro-buy').getAttribute('href');
  check(/^https:\/\/buy\.polar\.sh\//.test(buy ?? ''), 'and its window links to the Polar checkout', (buy ?? '').slice(0, 28) + '…');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: join(folder, 'editor.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(wide <= 1, 'on a phone nothing sticks out sideways', `${wide} px`);
  await page.screenshot({ path: join(folder, 'phone.png') });

  const stray = browser.errors.filter((e) => !/404/.test(e));
  check(stray.length === 0, 'no errors on the page', stray.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.log(' FAIL  the check stopped:', String(error).slice(0, 300));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : `\nAll pass. Pictures in ${folder}`);
process.exit(failed ? 1 : 0);
