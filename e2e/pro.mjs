// The paid plan check: a real browser (Edge, no window, sound off) with a paid plan set up and a stand-in for Polar.
// No real key, no real payment, and nothing is sent to Polar: every request to it is answered here.
//   node e2e/pro.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// The site reads these when it starts. Made-up ids: they only have to come back in the request.
process.env.VITE_POLAR_ORG_ID = 'org-for-the-check';
process.env.VITE_POLAR_BENEFIT_ID = 'benefit-for-the-check';
process.env.VITE_POLAR_CHECKOUT_URL = 'https://buy.example/pro';
process.env.VITE_POLAR_API = 'https://sandbox-api.polar.sh';

const { openBrowser, out, startSite } = await import('./lib.mjs');

const folder = join(out, 'pro');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};

const GOOD = 'CHIRP-GOOD-7F2A';
const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page, context } = browser;

/** What the page asked Polar, and how the stand-in answers: 'key' (by the key), 'down' or 'ended'. */
const asked = [];
let polar = 'key';
await context.route('**/v1/customer-portal/license-keys/validate', async (route) => {
  const request = route.request();
  if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
  const body = JSON.parse(request.postData() ?? '{}');
  asked.push({ url: request.url(), body });
  if (polar === 'down') return route.abort('internetdisconnected');
  const good = polar === 'key' && body.key === GOOD;
  return route.fulfill({
    status: good ? 200 : 404,
    headers: { 'access-control-allow-origin': '*' },
    contentType: 'application/json',
    body: JSON.stringify(good ? { status: 'granted', benefit_id: body.benefit_id, display_key: '****-7F2A', expires_at: null, customer: { email: 'buyer@example.com' } } : { error: 'ResourceNotFound', detail: 'License key not found.' }),
  });
});
// Anything else for Polar would be a mistake: let none of it out.
await context.route(/polar\.sh(?!\/v1\/customer-portal\/license-keys\/validate)/, (route) => route.abort());

const frame = () => page.getByTestId('preview').evaluate((canvas) => canvas.toDataURL());
const mark = () => page.getByTestId('pro-line').getAttribute('data-mark');
const stored = () => page.evaluate(() => localStorage.getItem('chirpclip.licence.v1'));
const editor = async () => {
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(900);
};

try {
  console.log('\nFree');
  await page.goto(site.url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await editor();
  check((await mark()) === 'on', 'a free clip carries the mark');
  check((await page.getByTestId('pro-line').innerText()).includes('Made with Chirpclip'), 'and the page says so next to the button');
  const free = await frame();
  check(asked.length === 0, 'nothing is asked of Polar before a key is typed', String(asked.length));

  console.log('\nA key that is not one');
  await page.getByTestId('pro-open').click();
  await page.getByTestId('pro-dialog').waitFor();
  check((await page.getByTestId('pro-unlock').isDisabled()) === true, 'the button waits for a key');
  check((await page.getByTestId('pro-buy').getAttribute('href')) === 'https://buy.example/pro', 'the checkout link is offered');
  await page.getByTestId('pro-input').fill('CHIRP-WRONG');
  await page.getByTestId('pro-unlock').click();
  await page.getByTestId('pro-problem').waitFor();
  check((await page.getByTestId('pro-problem').innerText()).includes('did not work'), 'a wrong key is told so');
  check((await mark()) === 'on' && (await stored()) === null, 'and nothing is unlocked or kept');
  await page.screenshot({ path: join(folder, '1-wrong-key.png') });

  console.log('\nNo connection');
  polar = 'down';
  await page.getByTestId('pro-input').fill(GOOD);
  await page.getByTestId('pro-unlock').click();
  await page.getByTestId('pro-problem').waitFor();
  check((await page.getByTestId('pro-problem').innerText()).includes('could not be checked'), 'without an answer the page says it could not check');
  check((await mark()) === 'on' && (await stored()) === null, 'and nothing is unlocked');
  polar = 'key';

  console.log('\nA good key');
  await page.getByTestId('pro-input').fill(`  ${GOOD} `);
  await page.getByTestId('pro-unlock').click();
  await page.getByTestId('pro-key').waitFor();
  const last = asked.at(-1);
  check(last.url === 'https://sandbox-api.polar.sh/v1/customer-portal/license-keys/validate', 'the question goes to the address that was set', last.url);
  check(JSON.stringify(last.body) === JSON.stringify({ key: GOOD, organization_id: 'org-for-the-check', benefit_id: 'benefit-for-the-check' }), 'with the key, the shop and the product, and nothing else', JSON.stringify(last.body));
  check((await page.getByTestId('pro-key').innerText()).trim() === '****-7F2A', 'the key is shown with most of it hidden');
  await page.screenshot({ path: join(folder, '2-unlocked.png') });
  const kept = await stored();
  check(kept !== null && kept.includes(GOOD) && !kept.includes('buyer@example.com'), 'the key is kept in the browser, the buyer’s email is not');
  await page.keyboard.press('Escape');
  await page.getByTestId('pro-dialog').waitFor({ state: 'detached' });
  check((await mark()) === 'off', 'the clip is made without the mark');
  check((await page.getByTestId('pro-line').innerText()).includes('Pro'), 'and the page says Pro is on');
  const paid = await frame();
  check(paid !== free, 'the picture itself changed: the mark is gone from the frame');
  await page.screenshot({ path: join(folder, '3-editor-pro.png') });

  console.log('\nThe next visit');
  const before = asked.length;
  await page.reload();
  await editor();
  check((await mark()) === 'off', 'Pro is still on after a reload');
  check(asked.length === before, 'and Polar is not asked again the same day', String(asked.length - before));

  console.log('\nA day later, the key has ended');
  polar = 'ended';
  await page.evaluate(() => {
    const licence = JSON.parse(localStorage.getItem('chirpclip.licence.v1'));
    licence.checkedAt -= 2 * 24 * 60 * 60 * 1000;
    localStorage.setItem('chirpclip.licence.v1', JSON.stringify(licence));
  });
  await page.reload();
  await editor();
  await page.waitForFunction(() => document.querySelector('[data-testid="pro-line"]')?.getAttribute('data-mark') === 'on', null, { timeout: 10_000 }).catch(() => {});
  check(asked.length === before + 1, 'the stored key is asked about again', String(asked.length - before));
  check((await mark()) === 'on' && (await stored()) === null, 'and an ended key puts the mark back and is dropped');

  console.log('\nA day later, no connection');
  polar = 'key';
  await page.getByTestId('pro-open').click();
  await page.getByTestId('pro-input').fill(GOOD);
  await page.getByTestId('pro-unlock').click();
  await page.getByTestId('pro-key').waitFor();
  polar = 'down';
  await page.evaluate(() => {
    const licence = JSON.parse(localStorage.getItem('chirpclip.licence.v1'));
    licence.checkedAt -= 2 * 24 * 60 * 60 * 1000;
    localStorage.setItem('chirpclip.licence.v1', JSON.stringify(licence));
  });
  await page.reload();
  await editor();
  await page.waitForTimeout(1200);
  check((await mark()) === 'off' && (await stored()) !== null, 'a key that was good stays good without a connection');

  console.log('\nTaking the key out');
  await page.getByTestId('pro-open').click();
  await page.getByTestId('pro-forget').click();
  await page.getByTestId('pro-input').waitFor();
  check((await stored()) === null, 'the key is gone from the browser');
  await page.keyboard.press('Escape');
  check((await mark()) === 'on', 'and the mark is back');
  check((await frame()) === free, 'the frame is the free one again');
  await page.evaluate(() => localStorage.clear());

  const stray = browser.errors.filter((e) => !/404|Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(e));
  check(stray.length === 0, 'no errors on the page', stray.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} check(s) failed. Pictures in ${folder}` : `\nAll checks passed. Pictures in ${folder}`);
process.exit(failed ? 1 : 0);
