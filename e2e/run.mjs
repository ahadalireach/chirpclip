// The export check: makes real videos of the sample call in Edge (no window, sound off) and inspects the files.
//   node e2e/run.mjs            everything
//   node e2e/run.mjs quick      only the main vertical MP4
// A check fails loudly: the script ends with exit code 1 and says which one.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, startSite } from './lib.mjs';

const quick = process.argv.includes('quick');
const folder = join(out, 'exports');
mkdirSync(folder, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? '  (' + detail + ')' : ''}`);
}
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

/** What ffprobe says about a file. */
function probe(file) {
  const text = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-count_frames', '-of', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const data = JSON.parse(text);
  return { format: data.format, video: data.streams.find((s) => s.codec_type === 'video'), audio: data.streams.find((s) => s.codec_type === 'audio') };
}

/** The file's sound as plain numbers: one channel, 48 kHz. */
function soundOf(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
}

const RATE = 48000;
function rms(samples, from, to) {
  let sum = 0;
  const a = Math.max(0, Math.round(from * RATE));
  const b = Math.min(samples.length, Math.round(to * RATE));
  for (let i = a; i < b; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, b - a));
}
/** How much of the sound between two moments is a pure tone of `hz` (0 to 1). */
function toneShare(samples, from, to, hz = 440) {
  const a = Math.max(0, Math.round(from * RATE));
  const b = Math.min(samples.length, Math.round(to * RATE));
  let re = 0;
  let im = 0;
  let power = 0;
  for (let i = a; i < b; i++) {
    const phase = (2 * Math.PI * hz * i) / RATE;
    re += samples[i] * Math.cos(phase);
    im += samples[i] * Math.sin(phase);
    power += samples[i] * samples[i];
  }
  const n = Math.max(1, b - a);
  return power > 0 ? (2 * (re * re + im * im)) / n / power : 0;
}

/** How alike a picture of the video and the picture the canvas drew are (1 = the same). */
function likeness(video, time, png, name) {
  const fromVideo = join(folder, `${name}-video.png`);
  const fromCanvas = join(folder, `${name}-canvas.png`);
  writeFileSync(fromCanvas, Buffer.from(png.split(',')[1], 'base64'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(time), '-i', video, '-frames:v', '1', fromVideo]);
  const run = spawnSync('ffmpeg', ['-v', 'info', '-i', fromVideo, '-i', fromCanvas, '-lavfi', 'ssim', '-f', 'null', '-'], { encoding: 'utf8' });
  const match = /All:([0-9.]+)/.exec(run.stderr ?? '');
  return match ? Number(match[1]) : 0;
}

async function open(page, site, template, format) {
  const extra = 'headline=' + encodeURIComponent('Booked a dentist visit in 45 seconds. No human on the line.') + '&cta=' + encodeURIComponent('brightsmile.example');
  await page.goto(`${site.url}preview.html?template=${template}&format=${format}&${extra}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  const state = await page.evaluate(() => document.body.dataset.ready);
  if (state !== '1') throw new Error('The preview page failed: ' + (await page.textContent('#note')));
  return page.evaluate(() => ({ duration: window.chirp.duration, talk: window.chirp.talk, bleeps: window.chirp.bleeps, fps: window.chirp.fps }));
}

async function make(page, container) {
  const facts = await page.evaluate((kind) => window.chirp.export(kind), container);
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => window.chirp.save())]);
  const file = join(folder, download.suggestedFilename());
  await download.saveAs(file);
  return { facts, file };
}

const SIZES = { vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] };

const site = await startSite();
const browser = await openBrowser();
const { page } = browser;
let crashed = null;
try {
  // 1. The main one: vertical MP4, looked at closely.
  console.log('\nNight, vertical, MP4');
  const scene = await open(page, site, 'night', 'vertical');
  const main = await make(page, 'auto');
  const info = probe(main.file);
  const size = statSync(main.file).size;
  console.log(`  made in ${main.facts.took.toFixed(1)} s, ${(size / 1e6).toFixed(2)} MB, ${main.facts.frames} pictures${main.facts.software ? ', software encoder' : ''}`);
  check('the file is an MP4', main.facts.container === 'mp4' && main.file.endsWith('.mp4'), main.file);
  check('picture is H.264', info.video?.codec_name === 'h264', info.video?.codec_name);
  check('picture is 1080 by 1920', info.video?.width === 1080 && info.video?.height === 1920, `${info.video?.width}x${info.video?.height}`);
  check('30 pictures a second', info.video?.avg_frame_rate === '30/1' && info.video?.r_frame_rate === '30/1', `${info.video?.avg_frame_rate} avg, ${info.video?.r_frame_rate} base`);
  check('every picture is in the file', Number(info.video?.nb_read_frames) === main.facts.frames, `${info.video?.nb_read_frames} of ${main.facts.frames}`);
  check('colours every player can show (4:2:0)', /^yuvj?420p$/.test(info.video?.pix_fmt ?? ''), info.video?.pix_fmt);
  check('sound is AAC', info.audio?.codec_name === 'aac', info.audio?.codec_name);
  check('sound is 48 kHz, one channel', Number(info.audio?.sample_rate) === 48000 && info.audio?.channels === 1, `${info.audio?.sample_rate} Hz, ${info.audio?.channels} ch`);
  check('the video is as long as the scene', near(Number(info.format.duration), scene.duration, 0.08), `${Number(info.format.duration).toFixed(3)} s for ${scene.duration.toFixed(3)} s`);
  check('picture and sound end together', near(Number(info.video?.duration), Number(info.audio?.duration), 0.08), `${info.video?.duration} / ${info.audio?.duration}`);
  check('the file starts with its index (plays while loading)', moovFirst(main.file));
  check('a sensible size (under 16 MB for this 50 s clip)', size > 300_000 && size < 16_000_000, `${(size / 1e6).toFixed(2)} MB`);

  const sound = soundOf(main.file);
  check('the sound is not silent', rms(sound, 0, scene.talk) > 0.02, `level ${rms(sound, 0, scene.talk).toFixed(3)}`);
  check('the last screen is quiet', rms(sound, scene.talk + 0.3, scene.duration) < 0.005, `level ${rms(sound, scene.talk + 0.3, scene.duration).toFixed(4)}`);
  check('three private stretches', scene.bleeps.length === 3, String(scene.bleeps.length));
  for (const [i, span] of scene.bleeps.entries()) {
    const inside = toneShare(sound, span.start + 0.06, span.end - 0.06);
    check(`private stretch ${i + 1} is the tone and nothing else`, inside > 0.9, `${(inside * 100).toFixed(1)}% tone, ${span.start.toFixed(2)} to ${span.end.toFixed(2)} s`);
    // The tone must start where the picture hides the word: look for its first 20 ms.
    let onset = null;
    for (let t = span.start - 0.25; t < span.start + 0.25; t += 0.005) {
      if (toneShare(sound, t, t + 0.02) > 0.8 && rms(sound, t, t + 0.02) > 0.0012) {
        onset = t;
        break;
      }
    }
    check(`tone ${i + 1} starts on time`, onset !== null && near(onset, span.start, 0.04), onset === null ? 'not found' : `${((onset - span.start) * 1000).toFixed(0)} ms off`);
  }
  const before = scene.bleeps[0].start - 0.6;
  check('speech before a tone is speech, not tone', toneShare(sound, before, before + 0.4) < 0.3, `${(toneShare(sound, before, before + 0.4) * 100).toFixed(1)}% tone`);

  for (const wanted of [2.4, 14.2, 31.8, scene.talk + 1.6]) {
    const time = Math.round(wanted * scene.fps) / scene.fps;
    const png = await page.evaluate((t) => window.chirp.png(t), time);
    const score = likeness(main.file, time, png, `night-vertical-${time.toFixed(2)}`);
    check(`the picture at ${time.toFixed(2)} s matches the canvas`, score > 0.97, `likeness ${score.toFixed(3)}`);
  }

  if (!quick) {
    // 2. Stopping part-way.
    console.log('\nStopping an export');
    const stopped = await page.evaluate(async () => {
      const running = window.chirp.export('auto');
      const started = performance.now();
      await new Promise((resolve) => {
        const wait = () => (window.chirp.progress > 0.05 || performance.now() - started > 20000 ? resolve() : setTimeout(wait, 20));
        wait();
      });
      const at = window.chirp.progress;
      window.chirp.cancel();
      try {
        await running;
        return { outcome: 'finished', at };
      } catch (error) {
        return { outcome: error.name, at, waited: performance.now() - started };
      }
    });
    check('stopping ends the export with a clear signal', stopped.outcome === 'AbortError', `${stopped.outcome} at ${(stopped.at * 100).toFixed(0)}%`);

    // 3. The fallback file type, forced.
    console.log('\nNight, vertical, WebM (the fallback)');
    const webm = await make(page, 'webm');
    const w = probe(webm.file);
    console.log(`  made in ${webm.facts.took.toFixed(1)} s, ${(statSync(webm.file).size / 1e6).toFixed(2)} MB`);
    check('the fallback is a WebM', webm.facts.container === 'webm' && webm.file.endsWith('.webm'), webm.file);
    check('WebM picture codec', ['vp9', 'vp8', 'av1'].includes(w.video?.codec_name), w.video?.codec_name);
    check('WebM sound codec', ['opus', 'vorbis'].includes(w.audio?.codec_name), w.audio?.codec_name);
    check('WebM is the right size and length', w.video?.width === 1080 && w.video?.height === 1920 && near(Number(w.format.duration), scene.duration, 0.1), `${w.video?.width}x${w.video?.height}, ${Number(w.format.duration).toFixed(2)} s`);
    check('WebM sound is not silent', rms(soundOf(webm.file), 0, scene.talk) > 0.02);

    // 4. The other sizes and the light look.
    for (const [template, format] of [['paper', 'square'], ['night', 'wide'], ['stage', 'vertical']]) {
      console.log(`\n${template}, ${format}, MP4`);
      const other = await open(page, site, template, format);
      const made = await make(page, 'auto');
      const p = probe(made.file);
      const [width, height] = SIZES[format];
      console.log(`  made in ${made.facts.took.toFixed(1)} s, ${(statSync(made.file).size / 1e6).toFixed(2)} MB`);
      check(`${template} ${format}: H.264 and AAC in an MP4`, p.video?.codec_name === 'h264' && p.audio?.codec_name === 'aac' && made.facts.container === 'mp4', `${p.video?.codec_name} + ${p.audio?.codec_name}`);
      check(`${template} ${format}: ${width} by ${height}, 30 a second`, p.video?.width === width && p.video?.height === height && p.video?.avg_frame_rate === '30/1', `${p.video?.width}x${p.video?.height} ${p.video?.avg_frame_rate}`);
      check(`${template} ${format}: right length`, near(Number(p.format.duration), other.duration, 0.08), `${Number(p.format.duration).toFixed(2)} s`);
      check(`${template} ${format}: sound is not silent`, rms(soundOf(made.file), 0, other.talk) > 0.02);
      const time = Math.round(14.2 * other.fps) / other.fps;
      const png = await page.evaluate((t) => window.chirp.png(t), time);
      const score = likeness(made.file, time, png, `${template}-${format}-${time.toFixed(2)}`);
      check(`${template} ${format}: the picture at ${time.toFixed(2)} s matches the canvas`, score > 0.97, `likeness ${score.toFixed(3)}`);
    }
  }

  const stray = browser.errors.filter((e) => !/404/.test(e));
  check('no errors on the page', stray.length === 0, stray.join(' | ').slice(0, 300));
} catch (error) {
  crashed = error;
} finally {
  await browser.close();
  await site.close();
}

/** True when the MP4's index (moov) comes before its data (mdat). */
function moovFirst(file) {
  const trace = spawnSync('ffprobe', ['-v', 'trace', '-i', file], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr ?? '';
  const moov = trace.indexOf("type:'moov'");
  const mdat = trace.indexOf("type:'mdat'");
  return moov >= 0 && mdat >= 0 && moov < mdat;
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Files in ${folder}`);
if (crashed) console.error('\nThe run stopped early:', crashed);
if (failed.length || crashed) {
  for (const f of failed) console.error('FAILED:', f.name, f.detail);
  process.exit(1);
}
