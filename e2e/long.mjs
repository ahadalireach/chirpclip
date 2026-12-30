// A one-off try with a long recording: does the app stay usable with several minutes of call?
//   node e2e/long.mjs <file> [minutes to wait, default 15]
// Make a five-minute file from six copies of the demo call:
//   ffmpeg -f concat -safe 0 -i list.txt -c:a libmp3lame -b:a 128k long-call.mp3
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const file = resolve(process.argv[2] ?? join(out, 'long', 'long-call.mp3'));
const patience = Number(process.argv[3] ?? 15) * 60_000;
const folder = join(out, 'long');
mkdirSync(folder, { recursive: true });

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page } = browser;
try {
  await page.goto(site.url);
  const began = Date.now();
  await page.getByTestId('file').setInputFiles(file);
  await page.getByTestId('busy').waitFor({ timeout: 30_000 });
  const first = await Promise.race([page.getByTestId('export').waitFor({ timeout: patience }).then(() => 'editor'), page.getByTestId('problem').waitFor({ timeout: patience }).then(() => 'problem')]);
  const took = (Date.now() - began) / 1000;
  if (first === 'problem') {
    console.log(`The page gave up after ${took.toFixed(0)} s: ${await page.getByTestId('problem').innerText()}`);
  } else {
    await page.waitForTimeout(1000);
    const lines = await page.getByTestId('line').count();
    const length = await page.getByTestId('time').innerText();
    console.log(`Heard in ${took.toFixed(0)} s. ${lines} caption lines. Clip: ${length}.`);
    console.log((await page.getByTestId('hidden-count').innerText()).split('.')[0]);
    // A change to one word must not take long, even with this many. Timed inside the page (click to the second
    // picture after it), because the test tool's own clicking adds about a second on a busy laptop.
    const took1 = await page.evaluate(async () => {
      const lines = document.querySelectorAll('[data-testid=text]');
      const word = lines[Math.floor(lines.length / 2)].querySelector('button');
      const began = performance.now();
      word.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return { ms: performance.now() - began, hidden: word.getAttribute('aria-pressed') };
    });
    console.log(`Hiding one word took ${took1.ms.toFixed(0)} ms (hidden: ${took1.hidden}).`);
    await page.getByTestId('play').click();
    await page.waitForTimeout(3000);
    console.log(`After 3 s of playing the time says ${await page.getByTestId('time').innerText()}.`);
    await page.getByTestId('play').click();
    await page.screenshot({ path: join(folder, 'long-editor.png') });
  }
  const stray = browser.errors.filter((e) => !/404/.test(e));
  console.log(stray.length ? `Errors on the page:\n${stray.join('\n')}` : 'No errors on the page.');
} finally {
  await browser.close();
  await site.close();
}
