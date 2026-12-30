// The app check: a real browser (Edge, no window, sound off) goes through the whole thing the way a person would:
// sample call → review → look → video file; then a one-channel recording through the speech model; then a bad file.
//   node e2e/app.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, root, startSite } from './lib.mjs';

// This check is about the free tool: the paid plan is switched off here, whatever site/.env says.
// The paid plan has its own check, e2e/pro.mjs.
process.env.VITE_POLAR_ORG_ID = '';

const folder = join(out, 'app');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};
const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));

const site = await startSite();
const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page } = browser;
const text = (id) => page.getByTestId(id).innerText();
/** The editor has two tabs, Words and Look: what is on the other one cannot be clicked. */
const tab = (name) => page.getByTestId(`tab-${name}`).click();
/** Who speaks a caption line, as the page names them. */
const speakerOf = async (line) => (await line.getByTestId('speaker').innerText()).trim();
/** How many different colours the preview shows, and its size: a blank canvas has one colour. */
const picture = () =>
  page.getByTestId('preview').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4 * 97) sum += data[i] + data[i + 1] + data[i + 2];
    return { width: canvas.width, height: canvas.height, colours: seen.size, corner: [data[0], data[1], data[2]], sum };
  });

try {
  console.log('\nThe sample call');
  await page.goto(site.url);
  // The test browser keeps its storage between runs: start as a first-time visitor.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(800);
  const lines = await page.getByTestId('line').count();
  check(lines >= 10, 'the caption lines are listed', `${lines} lines`);
  check((await text('hidden-count')).startsWith('13 words are hidden'), 'the private words are found', (await text('hidden-count')).slice(0, 40));
  check((await page.getByTestId('unsure').count()) === 0, 'no warning about the speakers when each has a channel');
  let shown = await picture();
  check(shown.width === 540 && shown.height === 960 && shown.colours > 20, 'the preview shows the clip', `${shown.width}×${shown.height}, ${shown.colours} colours`);
  check((await page.getByTestId('brand-name').inputValue()) === 'Bright Smile Dental', 'the sample brings its business name');
  check((await page.getByTestId('pro-line').count()) === 0 && (await page.getByTestId('pro-dialog').count()) === 0, 'without a paid plan set up, nothing about Pro shows');
  await page.screenshot({ path: join(folder, '1-sample.png') });

  console.log('\nReview');
  const friday = page.getByRole('button', { name: 'Friday?', exact: true });
  await friday.click();
  check((await text('hidden-count')).startsWith('14 words are hidden (13 found'), 'a click hides a word', (await text('hidden-count')).slice(0, 44));
  check((await friday.getAttribute('aria-pressed')) === 'true', 'the hidden word says so to screen readers');
  await friday.click();
  check((await text('hidden-count')).startsWith('13 words are hidden'), 'a second click shows it again');
  check(await page.getByTestId('undo').isEnabled(), 'changes can be taken back');
  await page.getByTestId('undo').click();
  check((await text('hidden-count')).startsWith('14 words are hidden'), '"Undo" takes back the last change', (await text('hidden-count')).slice(0, 22));
  await page.keyboard.press('Control+z');
  check((await text('hidden-count')).startsWith('13 words are hidden') && (await page.getByTestId('undo').isDisabled()), 'Ctrl+Z does the same, until nothing is left to take back');
  const first = page.getByTestId('line').first();
  await first.getByRole('button', { name: 'Fix text' }).click();
  await first.getByLabel('Text of this line').fill('Thanks for calling Bright Smile Dental.');
  await first.getByLabel('Text of this line').press('Enter');
  const fixed = (await first.innerText()).replace(/\s+/g, ' ');
  check(fixed.includes('Thanks for calling Bright Smile Dental.'), 'a line of text can be fixed', fixed.slice(0, 70));
  await page.getByTestId('swap').click();
  check((await speakerOf(first)) === 'Caller', 'the two sides can be swapped');
  await page.getByTestId('swap').click();
  check((await speakerOf(first)) === 'Ava', 'and swapped back', await speakerOf(first));

  console.log('\nPlaying');
  await page.getByTestId('play').click();
  await page.waitForTimeout(1500);
  const playing = await text('time');
  await page.getByTestId('play').click();
  check(/^0:0[1-3]/.test(playing), 'the clip plays', playing);

  console.log('\nLook');
  const night = await picture();
  await tab('look');
  await page.getByTestId('look-stage').click();
  await page.waitForTimeout(400);
  const stage = await picture();
  check(stage.corner[0] > 150 && stage.corner[0] > stage.corner[2] + 80 && stage.colours > 20, 'the Stage look fills the frame with the brand colour', `corner ${stage.corner}`);
  await page.getByTestId('caller-mascot').click();
  await page.waitForTimeout(900);
  const twoFaces = await picture();
  check(twoFaces.sum !== stage.sum && (await page.getByTestId('caller-mascot').getAttribute('aria-pressed')) === 'true', 'the caller can get a mascot of its own', `picture changed by ${Math.abs(twoFaces.sum - stage.sum)}`);
  await page.getByTestId('look-paper').click();
  await page.getByTestId('size-square').click();
  await page.getByTestId('brand-headline').fill('Booked in 40 seconds');
  await page.getByTestId('brand-cta').fill('brightsmile.example');
  await page.waitForTimeout(600);
  shown = await picture();
  check(shown.width === 540 && shown.height === 540, 'the size changes', `${shown.width}×${shown.height}`);
  check(shown.corner[0] > 200 && night.corner[0] < 60, 'the look changes from dark to light', `corner ${night.corner} → ${shown.corner}`);
  const logoFile = join(folder, 'logo.png');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x1e6fd9:s=96x96', '-frames:v', '1', logoFile]);
  await page.getByTestId('logo-file').setInputFiles(logoFile);
  await page.getByTestId('logo-remove').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(400);
  const blue = await page.getByTestId('preview').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, Math.round(canvas.height / 4)).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 70 && data[i + 1] > 80 && data[i + 1] < 140 && data[i + 2] > 180) count++;
    return count;
  });
  check(blue > 200, 'a logo can be added and shows in the clip', `${blue} blue pixels`);
  await page.screenshot({ path: join(folder, '2-paper-square.png') });

  console.log('\nA part of the call');
  await tab('words');
  const all = await page.getByTestId('line').all();
  await all[6].hover();
  await all[6].getByRole('button', { name: 'From here' }).click();
  await all[9].hover();
  await all[9].getByRole('button', { name: 'To here' }).click();
  const range = await text('range');
  check(/^Using \d:\d\d to \d:\d\d/.test(range), 'a part of the call can be chosen', range.slice(0, 26));
  const outside = await page.locator('.line.outside').count();
  check(outside === lines - 4, 'the lines outside the part are dimmed', `${outside} of ${lines}`);
  const short = await text('time');
  check(/\/ 0:(0\d|1\d|2\d)$/.test(short), 'the clip is now short', short);

  console.log('\nThe video');
  const waiting = page.waitForEvent('download', { timeout: 300_000 });
  await page.getByTestId('export').click();
  await page.getByTestId('export-progress').waitFor({ timeout: 10_000 });
  const download = await waiting;
  const file = join(folder, download.suggestedFilename());
  await download.saveAs(file);
  await page.getByTestId('made').waitFor({ timeout: 20_000 });
  const facts = probe(file);
  const video = facts.streams.find((s) => s.codec_type === 'video');
  const audio = facts.streams.find((s) => s.codec_type === 'audio');
  check(download.suggestedFilename() === 'bright-smile-dental-square.mp4', 'the file has a sensible name', download.suggestedFilename());
  check(video?.codec_name === 'h264' && audio?.codec_name === 'aac', 'it is an MP4 with H.264 picture and AAC sound', `${video?.codec_name} + ${audio?.codec_name}`);
  check(video?.width === 1080 && video?.height === 1080, 'it has the chosen size', `${video?.width}×${video?.height}`);
  const length = Number(facts.format.duration);
  check(length > 8 && length < 30, 'it is as long as the chosen part plus the last screen', `${length.toFixed(2)} s`);
  check((await text('made')).includes('bright-smile-dental-square.mp4'), 'the page says where it was saved', (await text('made')).slice(0, 60));
  await page.screenshot({ path: join(folder, '3-made.png') });

  console.log('\nThe next visit');
  await page.reload();
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  check((await page.getByTestId('look-paper').getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('size-square').getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('caller-mascot').getAttribute('aria-pressed')) === 'true', 'the look, the size and the caller\'s face are remembered');
  check((await page.getByTestId('brand-headline').inputValue()) === 'Booked in 40 seconds', 'the texts are remembered');
  check((await page.getByTestId('logo-remove').count()) === 1, 'the logo is remembered');

  console.log('\nA recording with everyone on one channel, heard by the speech model');
  await page.getByTestId('another').click();
  await page.getByTestId('file').setInputFiles(join(root, 'fixtures', 'demo-call-mono.mp3'));
  await page.getByTestId('busy').waitFor({ timeout: 20_000 });
  await page.screenshot({ path: join(folder, '4-listening.png') });
  await page.getByTestId('export').waitFor({ timeout: 300_000 });
  await page.waitForTimeout(800);
  // Every word is its own button, so the page's text has a line break after each: put them back on one line.
  const heard = await page.getByTestId('line').evaluateAll((lines) =>
    lines.map((line) => ({ who: line.querySelector('[data-testid=speaker]').innerText.trim(), said: line.querySelector('[data-testid=text]').innerText.replace(/\s+/g, ' ').trim() })),
  );
  const speakers = heard.map((line) => line.who);
  const heardLines = heard.map((line) => `${line.who} ${line.said}`);
  console.log(`      ${heardLines.length} lines; speakers: ${speakers.join(', ')}`);
  check(heardLines.length >= 8, 'the words came back as caption lines', `${heardLines.length} lines`);
  check((await page.getByTestId('unsure').count()) === 0, 'the two voices were told apart');
  check(speakers[0] === 'Ava' && speakers.includes('Caller'), 'the voice that answers is the agent, and both speakers are there');
  const callerSays = heardLines.filter((t) => t.startsWith('Caller')).join(' ');
  const agentSays = heardLines.filter((t) => t.startsWith('Ava')).join(' ');
  check(/my name is/.test(callerSays) && /cleaning/.test(callerSays) && !/schedule/.test(callerSays), 'the caller got the caller\'s lines');
  check(/Bright Smile Dental/.test(agentSays) && /schedule/.test(agentSays) && !/my name is/.test(agentSays), 'the agent got the agent\'s lines');
  const hidden = await page.locator('[data-testid=text] [data-hidden]').allInnerTexts();
  console.log(`      hidden: ${hidden.join(' ')}`);
  check(hidden.some((w) => /Daniel/.test(w)) && hidden.some((w) => /Brooks/.test(w)) && hidden.some((w) => /\d{3}/.test(w)), 'the name and the phone number are hidden');
  const first2 = page.getByTestId('line').first();
  await first2.getByTestId('speaker').click();
  check((await speakerOf(first2)) === 'Caller', 'one line can be given to the other speaker');
  await page.getByTestId('line').first().getByTestId('speaker').click();
  shown = await picture();
  check(shown.colours > 20, 'the preview shows this clip too', `${shown.colours} colours`);
  await page.screenshot({ path: join(folder, '5-one-channel.png') });

  console.log('\nStopping in the middle');
  await page.getByTestId('another').click();
  await page.getByTestId('file').setInputFiles(join(root, 'fixtures', 'demo-call-mono.mp3'));
  await page.getByRole('heading', { name: 'Listening to the call' }).waitFor({ timeout: 120_000 });
  await page.getByTestId('stop').click();
  await page.getByTestId('sample').waitFor({ timeout: 20_000 });
  check((await page.getByTestId('problem').count()) === 0 && (await page.getByTestId('busy').count()) === 0, '"Stop" while listening goes back to the start, without a complaint');

  console.log('\nA file that is not sound');
  const bad = join(folder, 'not-sound.mp3');
  writeFileSync(bad, 'This is a text file with a sound file\'s name.');
  await page.getByTestId('file').setInputFiles(bad);
  await page.getByTestId('problem').waitFor({ timeout: 20_000 });
  check((await text('problem')).includes('could not be read as sound'), 'it says so in plain words', await text('problem'));
  check((await page.getByTestId('sample').count()) === 1, 'and the start screen is back');

  console.log('\nStarting over');
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  await tab('look');
  await page.getByTestId('reset-look').click();
  check((await page.getByTestId('look-night').getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('caller-figure').getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('brand-headline').inputValue()) === '' && (await page.getByTestId('logo-remove').count()) === 0, '"Start over" brings back the first look, empty texts and no logo');
  check((await page.getByTestId('brand-name').inputValue()) === 'Your business', 'and the plain business name');
  await page.evaluate(() => localStorage.clear());

  const stray = browser.errors.filter((e) => !/404/.test(e) && !/decod/i.test(e));
  check(stray.length === 0, 'no errors on the page', stray.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} check(s) failed. Pictures in ${folder}` : `\nAll checks passed. Pictures in ${folder}`);
process.exit(failed ? 1 : 0);
