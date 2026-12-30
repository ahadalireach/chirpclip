// The keyboard check: goes through the tool without a mouse, the way someone who cannot use one would.
// Every stop must show where the focus is, and the whole way from the first screen to a video file must work.
//   node e2e/keys.mjs
import { openBrowser, startSite } from './lib.mjs';

let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page } = browser;

/** What has the focus: a short name for it, and whether a ring or outline shows it. */
const focused = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const style = getComputedStyle(el);
    const ring = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
    const box = el.getBoundingClientRect();
    const name = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 40) || el.tagName.toLowerCase();
    return { name, tag: el.tagName.toLowerCase(), ring, seen: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight };
  });

/** The page scrolls smoothly to what gets the focus: wait until it has stopped moving. */
const settle = () =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let last = -1;
        let same = 0;
        const tick = () => {
          if (scrollY === last) same++;
          else same = 0;
          last = scrollY;
          if (same > 4) done();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );

/** Presses Tab until the wanted control has the focus. Returns every stop on the way. */
async function tabTo(want, most = 60) {
  const stops = [];
  for (let i = 0; i < most; i++) {
    await page.keyboard.press('Tab');
    await settle();
    const now = await focused();
    if (!now) continue;
    stops.push(now);
    if (now.name === want) return stops;
  }
  return stops;
}

try {
  console.log('\nThe first screen');
  await page.goto(site.url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1500);
  const first = await tabTo('never', 30);
  const names = first.map((s) => s.name);
  console.log('        stops: ' + names.join(' → '));
  check(names.includes('Choose a file') && names.includes('sample') && names.includes('model'), 'the file button, the sample and the model list can be reached');
  check(names.includes('Ahad Ali') && names.includes('Chirpling'), 'the links at the bottom can be reached');
  const dim = first.filter((s) => !s.ring);
  check(dim.length === 0, 'every stop shows where the focus is', dim.map((s) => s.name).join(', ') || `${first.length} stops`);
  const lost = first.filter((s) => !s.seen);
  check(lost.length === 0, 'the page scrolls to each stop', lost.map((s) => s.name).join(', ') || 'all in view');

  console.log('\nThe sample call, opened with Enter');
  await page.reload();
  await page.waitForTimeout(800);
  await tabTo('sample');
  await page.keyboard.press('Enter');
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(600);
  check(true, 'the editor opens');

  console.log('\nThe words');
  const toWords = await tabTo('Skip the words, go to the video', 20);
  check(toWords.at(-1)?.name === 'Skip the words, go to the video', 'a way past the words comes before them', toWords.map((s) => s.name).join(' → '));
  check(toWords.at(-1)?.ring && toWords.at(-1)?.seen, 'and it can be seen when it has the focus');
  // Into the words: hide one with the keyboard, then take it back.
  const before = await page.getByTestId('hidden-count').innerText();
  const stops = await tabTo('Thank', 8);
  const word = stops.at(-1)?.name === 'Thank' ? stops.at(-1) : null;
  console.log('        stops: ' + stops.map((s) => s.name).join(' → '));
  check(stops.every((s) => s.ring), 'every stop in a line shows where the focus is', stops.filter((s) => !s.ring).map((s) => s.name).join(', ') || 'yes');
  check(Boolean(word), 'the first word is a button a keyboard can reach');
  await page.keyboard.press('Enter');
  const after = await page.getByTestId('hidden-count').innerText();
  check(after !== before, 'Enter hides the word that has the focus', `${before.slice(0, 22)} → ${after.slice(0, 22)}`);
  await page.keyboard.press('Control+z');
  check((await page.getByTestId('hidden-count').innerText()) === before, 'Ctrl+Z takes it back');

  console.log('\nPast the words, to the video');
  await page.getByRole('button', { name: 'Skip the words, go to the video' }).focus();
  await page.keyboard.press('Enter');
  const onPlay = await focused();
  check(onPlay?.name === 'play', 'the skip lands on the play button', onPlay?.name);
  await page.keyboard.press('Space');
  await page.waitForTimeout(700);
  check((await page.getByTestId('play').getAttribute('aria-label')) === 'Pause', 'Space plays the clip');
  await page.keyboard.press('Space');
  check((await page.getByTestId('play').getAttribute('aria-label')) === 'Play', 'and Space stops it');
  await page.keyboard.press('Tab');
  const sound = await focused();
  check(sound?.name === 'mute', 'the sound button is next', sound?.name);
  await page.keyboard.press('Space');
  check((await page.getByTestId('mute').getAttribute('aria-pressed')) === 'true', 'Space turns the sound off');
  await page.keyboard.press('Space');
  check((await page.getByTestId('mute').getAttribute('aria-pressed')) === 'false', 'and on again');
  await page.keyboard.press('Tab');
  const slider = await focused();
  check(slider?.tag === 'span' || slider?.name.toLowerCase().includes('position') || slider?.name.toLowerCase().includes('time'), 'then the time slider', slider?.name);
  const time = await page.getByTestId('time').innerText();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  check((await page.getByTestId('time').innerText()) !== time, 'the arrow keys move through the clip', `${time} → ${await page.getByTestId('time').innerText()}`);

  console.log('\nThe look');
  await page.getByTestId('tab-words').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  check((await page.getByTestId('tab-look').getAttribute('data-state')) === 'active', 'the arrow keys change the tab');
  const look = await tabTo('look-stage', 12);
  check(look.at(-1)?.name === 'look-stage' && look.every((s) => s.ring), 'the looks come next and show the focus', look.map((s) => s.name).join(' → '));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check((await page.getByTestId('look-stage').getAttribute('aria-pressed')) === 'true' || (await page.getByTestId('look-stage').getAttribute('aria-checked')) === 'true', 'Enter chooses a look');
  const rest = await tabTo('export', 60);
  const noRing = rest.filter((s) => !s.ring);
  check(rest.at(-1)?.name === 'export', 'the make-video button can be reached', `${rest.length} stops`);
  check(noRing.length === 0, 'every stop on the way shows where the focus is', noRing.map((s) => s.name).join(', ') || 'yes');
  console.log('        stops: ' + rest.map((s) => s.name).join(' → '));

  console.log('\nThe video, made with Enter');
  const waiting = page.waitForEvent('download', { timeout: 300_000 });
  await page.keyboard.press('Enter');
  const download = await waiting;
  check(download.suggestedFilename().endsWith('.mp4'), 'the file is made', download.suggestedFilename());
  await page.getByTestId('made').waitFor({ timeout: 20_000 });
  const errors = browser.errors.filter((e) => !/favicon/.test(e));
  check(errors.length === 0, 'no errors on the page', errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.log(' FAIL  the check stopped:', String(error).slice(0, 400));
} finally {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} failed` : '\nAll pass');
process.exit(failed ? 1 : 0);
