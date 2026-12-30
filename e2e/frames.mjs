// Saves frames of the sample call so a template can be looked at: node e2e/frames.mjs [template] [format ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const template = process.argv[2] ?? 'night';
const formats = process.argv.length > 3 ? process.argv.slice(3) : ['vertical', 'square', 'wide'];
const extra = process.env.FRAME_QUERY ?? 'headline=' + encodeURIComponent('Booked a dentist visit in 45 seconds. No human on the line.') + '&cta=' + encodeURIComponent('brightsmile.example');
const times = (process.env.FRAME_TIMES ?? '0,2.4,8.6,14.2,18.4,31.8,44').split(',').map(Number);

const site = await startSite();
const browser = await openBrowser();
const folder = join(out, 'frames');
mkdirSync(folder, { recursive: true });
try {
  for (const format of formats) {
    await browser.page.goto(`${site.url}preview.html?template=${template}&format=${format}&${extra}`);
    await browser.page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
    const state = await browser.page.evaluate(() => document.body.dataset.ready);
    if (state !== '1') throw new Error('preview failed: ' + (await browser.page.textContent('#note')));
    const info = await browser.page.evaluate(() => ({ duration: window.chirp.duration, talk: window.chirp.talk, lines: window.chirp.lines, split: window.chirp.split, hidden: window.chirp.hidden }));
    console.log(format, JSON.stringify(info));
    for (const time of [...times, info.talk + 1.6]) {
      const data = await browser.page.evaluate((t) => window.chirp.png(t), time);
      const file = join(folder, `${template}-${format}-${time.toFixed(1).padStart(4, '0')}.png`);
      writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
    }
  }
  if (browser.errors.length) console.log('page errors:', browser.errors);
} finally {
  await browser.close();
  await site.close();
}
console.log('frames in', folder);
