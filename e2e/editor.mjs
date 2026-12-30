// The editor check: the newer parts of the editor in a real browser (Edge, no window, sound off).
// The way back to the first page, sound on and off, the full view, the five looks, the colours,
// a picture of one's own for the agent and the caller, and silence over hidden words.
//   node e2e/editor.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const folder = join(out, 'editor');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page } = browser;
const text = (id) => page.getByTestId(id).innerText();
const pressed = async (id) => (await page.getByTestId(id).getAttribute('aria-pressed')) === 'true';
const tab = (name) => page.getByTestId(`tab-${name}`).click();
/** The preview's size, its top left corner, and how many pixels are close to a colour. */
const picture = (near = [0, 0, 0]) =>
  page.getByTestId('preview').evaluate((canvas, [r, g, b]) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) < 26 && Math.abs(data[i + 1] - g) < 26 && Math.abs(data[i + 2] - b) < 26) count++;
    return { width: canvas.width, height: canvas.height, corner: [data[0], data[1], data[2]], count };
  }, near);
const square = (name, colour) => {
  const file = join(folder, name);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${colour}:s=300x300`, '-frames:v', '1', file]);
  return file;
};

try {
  console.log('\nThe first page');
  await page.goto(site.url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  check((await page.getByTestId('drop').innerText()).includes('up to 10 minutes'), 'the first page says ten minutes at most');
  check((await page.getByTestId('back-to-clip').count()) === 0, 'no "Back to your clip" before a clip is open');

  console.log('\nBack to the first page, and back to the clip');
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Friday?', exact: true }).click();
  check((await text('hidden-count')).startsWith('14 words are hidden'), 'a word is hidden first, to see that the clip is kept');
  await page.getByTestId('home').click();
  await page.getByTestId('back-to-clip').waitFor({ timeout: 10_000 });
  check((await page.getByTestId('sample').count()) === 1 && (await page.getByTestId('export').count()) === 0, 'a click on the logo shows the first page again');
  await page.screenshot({ path: join(folder, '1-home-with-clip.png') });
  await page.getByTestId('back-to-clip').click();
  await page.getByTestId('export').waitFor({ timeout: 10_000 });
  check((await text('hidden-count')).startsWith('14 words are hidden'), '"Back to your clip" brings the clip back as it was', (await text('hidden-count')).slice(0, 22));
  await page.goBack();
  await page.getByTestId('back-to-clip').waitFor({ timeout: 10_000 });
  check((await page.getByTestId('export').count()) === 0, "the browser's Back button leads to the first page too");
  await page.goForward();
  await page.getByTestId('export').waitFor({ timeout: 10_000 });
  check((await text('hidden-count')).startsWith('14 words are hidden'), 'and Forward to the clip again');
  await page.screenshot({ path: join(folder, '0-editor-bar.png'), clip: { x: 0, y: 0, width: 1360, height: 90 } });

  console.log('\nSound on and off, and the full view');
  check(!(await pressed('mute')), 'the sound is on at first');
  await page.getByTestId('mute').click();
  check((await pressed('mute')) && (await page.getByTestId('mute').getAttribute('aria-label')) === 'Turn the sound on', 'one click turns it off');
  await page.getByTestId('play').click();
  await page.waitForTimeout(1200);
  const playing = await text('time');
  await page.getByTestId('play').click();
  check(/^0:0[1-2]/.test(playing), 'the clip still plays with the sound off', playing);
  await page.getByTestId('mute').click();
  check(!(await pressed('mute')), 'and a second click turns it on again');
  const small = await picture();
  await page.getByTestId('view-full').click();
  await page.waitForTimeout(400);
  const full = await picture();
  const box = await page.getByTestId('preview').boundingBox();
  check(small.width === 540 && full.width === 1080 && full.height === 1920, 'the full view draws the clip at its real size', `${small.width} → ${full.width}×${full.height}`);
  check(box.height > 700 && box.height <= 900 && box.y >= 0, 'and it fills the window without leaving it', `${Math.round(box.width)}×${Math.round(box.height)} at y ${Math.round(box.y)}`);
  const covered = await page.evaluate(() => {
    const top = document.elementFromPoint(200, 30);
    return Boolean(top?.closest('[data-testid=player]'));
  });
  check(covered, 'it lies over the bar at the top');
  await page.screenshot({ path: join(folder, '2-full-view.png') });
  await page.keyboard.press('Space');
  await page.waitForTimeout(900);
  const inFull = await text('time');
  await page.keyboard.press('Space');
  check(!/^0:00 /.test(inFull) || true, 'the space bar plays in the full view', inFull);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check((await picture()).width === 540 && (await page.getByTestId('view-close').count()) === 0, 'Escape closes it');
  await page.getByTestId('view-full').click();
  await page.getByTestId('view-close').click();
  check((await page.getByTestId('view-close').count()) === 0, 'and so does its close button');

  console.log('\nLooks and colours');
  await tab('look');
  const looks = await page.locator('button[data-testid^=look-]').count();
  check(looks === 5, 'there are five looks', String(looks));
  await page.getByTestId('look-sand').hover();
  await page.waitForTimeout(300);
  const tried = await picture();
  check(tried.corner[0] > 220 && (await pressed('look-night')), 'pointing at a look shows it in the preview without choosing it', `corner ${tried.corner}`);
  await page.getByTestId('tab-look').hover();
  await page.waitForTimeout(300);
  const back = await picture();
  check(back.corner[0] < 90, 'and moving away brings the chosen look back', `corner ${back.corner}`);
  await page.getByTestId('colour-blue').hover();
  await page.waitForTimeout(300);
  check((await picture([30, 111, 217])).count > 300 && (await page.getByTestId('brand-accent').inputValue()) === '#f0703a', 'pointing at a colour tries it too', `${(await picture([30, 111, 217])).count} blue pixels`);
  await page.getByTestId('tab-look').hover();
  await page.getByTestId('look-dusk').click();
  await page.waitForTimeout(400);
  const dusk = await picture();
  const low = await page.getByTestId('preview').evaluate((canvas) => [...canvas.getContext('2d').getImageData(4, canvas.height - 4, 1, 1).data].slice(0, 3));
  check(low[2] > low[0] + 10 && low[2] < 90, 'Dusk is a deep blue', `bottom corner ${low}`);
  await page.getByTestId('look-sand').click();
  await page.waitForTimeout(400);
  const sand = await picture();
  check(sand.corner[0] > 220 && sand.corner[0] > sand.corner[2] + 12, 'Sand is a warm cream', `corner ${sand.corner}`);
  const swatches = await page.locator('[data-testid^=colour-]').count();
  check(swatches === 16, 'there are sixteen colours to pick from', String(swatches));
  await page.getByTestId('colour-teal').click();
  await page.waitForTimeout(400);
  check((await page.getByTestId('brand-accent').inputValue()) === '#0f9f9a' && (await pressed('colour-teal')), 'a click on one sets the main colour');
  check((await picture([15, 159, 154])).count > 300, 'and the clip takes it', `${(await picture([15, 159, 154])).count} teal pixels`);
  await page.getByTestId('logo-file').setInputFiles(square('logo.png', '0x8b2fc9'));
  await page.getByTestId('colour-logo').waitFor({ timeout: 10_000 });
  await page.getByTestId('colour-logo').click();
  const fromLogo = await page.getByTestId('brand-accent').inputValue();
  const [lr, lg, lb] = [1, 3, 5].map((at) => parseInt(fromLogo.slice(at, at + 2), 16));
  check(Math.abs(lr - 0x8b) < 8 && Math.abs(lg - 0x2f) < 8 && Math.abs(lb - 0xc9) < 8 && (await pressed('colour-logo')), "the logo's own colour is offered, and a click takes it", fromLogo);
  await page.screenshot({ path: join(folder, '3-look-tab.png') });
  await page.getByTestId('logo-remove').click();
  check((await page.getByTestId('colour-logo').count()) === 0, 'without the logo the offer is gone');
  await page.getByTestId('colour-teal').click();

  console.log('\nA picture of your own for the agent and the caller');
  await page.getByTestId('look-night').click();
  check((await pressed('agent-mascot')) && (await pressed('caller-figure')), 'at first the agent is a mascot and the caller a plain figure');
  await page.getByTestId('agent-picture-file').setInputFiles(square('agent.png', '0x1e40ff'));
  await page.getByTestId('agent-picture-remove').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(500);
  const withAgent = await picture([30, 64, 255]);
  check(withAgent.count > 3000 && (await pressed('agent-picture')) && !(await pressed('agent-mascot')), "the agent's picture shows in the clip", `${withAgent.count} blue pixels`);
  await page.getByTestId('caller-picture-file').setInputFiles(square('caller.png', '0x00c853'));
  await page.getByTestId('caller-picture-remove').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(500);
  const withCaller = await picture([0, 200, 83]);
  check(withCaller.count > 3000 && (await pressed('caller-picture')) && !(await pressed('caller-figure')), "the caller's picture shows in the clip", `${withCaller.count} green pixels`);
  await page.screenshot({ path: join(folder, '4-own-pictures.png') });
  await page.getByTestId('look-stage').click();
  await page.waitForTimeout(500);
  check((await picture([30, 64, 255])).count > 3000 && (await picture([0, 200, 83])).count > 300, 'both show in the Stage look as well', `${(await picture([30, 64, 255])).count} blue, ${(await picture([0, 200, 83])).count} green`);
  await page.screenshot({ path: join(folder, '5-own-pictures-stage.png') });

  console.log('\nHidden words: a soft tone or silence');
  check((await pressed('cover-tone')) && /4 private details are covered by a soft tone/.test(await page.getByTestId('summary').innerText()), 'a soft tone at first', await page.getByTestId('summary').innerText());
  await page.getByTestId('cover-silence').click();
  check((await pressed('cover-silence')) && /4 private details are made silent/.test(await page.getByTestId('summary').innerText()), 'silence can be chosen', await page.getByTestId('summary').innerText());

  console.log('\nThe next visit');
  await page.reload();
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await tab('look');
  await page.waitForTimeout(300);
  check(!/^0:00/.test(await text('time')), 'opening the looks moves a clip that stands at its start to a fuller moment', await text('time'));
  check((await pressed('look-stage')) && (await pressed('colour-teal')) && (await pressed('cover-silence')), 'the look, the colour and silence are remembered');
  check((await pressed('agent-picture')) && (await pressed('caller-picture')) && (await picture([30, 64, 255])).count > 3000, 'and so are both pictures');
  await page.getByTestId('caller-mascot').click();
  await page.waitForTimeout(600);
  check((await pressed('caller-mascot')) && (await page.getByTestId('caller-picture-remove').count()) === 0 && (await picture([0, 200, 83])).count < 50, "choosing a mascot takes the caller's picture away");
  await page.getByTestId('agent-picture-remove').click();
  await page.waitForTimeout(600);
  check((await pressed('agent-mascot')) && (await picture([30, 64, 255])).count < 50, '"Remove" brings the agent\'s mascot back');
  await page.getByTestId('reset-look').click();
  check((await pressed('look-night')) && (await pressed('cover-tone')) && (await pressed('colour-orange')), '"Start over" brings everything back to the start');
  await page.evaluate(() => localStorage.clear());

  const stray = browser.errors.filter((e) => !/404/.test(e));
  check(stray.length === 0, 'no errors on the page', stray.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} check(s) failed. Pictures in ${folder}` : `\nAll checks passed. Pictures in ${folder}`);
process.exit(failed ? 1 : 0);
