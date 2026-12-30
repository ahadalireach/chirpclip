// Speech-to-text check: the sample call is heard by the speech model in a real browser (Edge, no window,
// sound off) and compared with what was really said.
//   node e2e/asr.mjs            the standard model
//   node e2e/asr.mjs fast       the small one
//   node e2e/asr.mjs fast standard careful
// The first run of a model downloads it (41 to 249 MB) into the browser profile on D:.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, out, root, startSite } from './lib.mjs';

const NAMES = { standard: 0, fast: 1, careful: 2 };
/** The most wrong words allowed, as a share of the words said, and the time a full run may take. */
const LIMITS = { standard: 0.08, fast: 0.12, careful: 0.08 };
const wanted = process.argv.slice(2).filter((a) => a in NAMES);
const device = process.argv.includes('webgpu') ? 'webgpu' : 'wasm';
if (!wanted.length) wanted.push('standard');

const truth = JSON.parse(readFileSync(join(root, 'fixtures', 'demo-call.truth.json'), 'utf8'));
const folder = join(out, 'asr');
mkdirSync(folder, { recursive: true });

let failed = 0;
const check = (ok, text) => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}`);
};

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const TENS = { 20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty' };
const number = (digits) => {
  const n = Number(digits);
  if (digits.length <= 2 && digits[0] !== '0') {
    if (n < SMALL.length) return [SMALL[n]];
    if (TENS[n]) return [TENS[n]];
  }
  return [...digits].map((d) => SMALL[Number(d)]);
};
/** Words as they are compared: small letters, no punctuation, numbers spelled out. Each keeps the time of the word it came from. */
function plain(words) {
  const list = [];
  for (const word of words) {
    const text = word.text.toLowerCase().replace(/[’`]/g, "'");
    for (const bit of text.split(/[^a-z0-9']+/).filter(Boolean)) {
      const parts = bit.match(/\d+|[a-z']+/g) ?? [];
      for (const part of parts) {
        const spelled = /^\d+$/.test(part) ? number(part) : [part.replace(/^'+|'+$/g, '')];
        // `whole` marks a token that is its word, so its time can be compared.
        for (const token of spelled) if (token) list.push({ token, start: word.start, end: word.end, speaker: word.speaker, whole: parts.length === 1 && spelled.length === 1 });
      }
    }
  }
  return list;
}

/** Lines up what was heard with what was said. Returns the pairs that match and the count of each kind of mistake. */
function compare(said, heard) {
  const n = said.length;
  const m = heard.length;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) cost[i][0] = i;
  for (let j = 0; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + (said[i - 1].token === heard[j - 1].token ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  const pairs = [];
  const mistakes = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (said[i - 1].token === heard[j - 1].token ? 0 : 1)) {
      if (said[i - 1].token === heard[j - 1].token) pairs.push([said[i - 1], heard[j - 1]]);
      else mistakes.push(`"${said[i - 1].token}" heard as "${heard[j - 1].token}"`);
      i--;
      j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      mistakes.push(`"${said[i - 1].token}" missed`);
      i--;
    } else {
      mistakes.push(`"${heard[j - 1].token}" made up`);
      j--;
    }
  }
  return { wrong: cost[n][m], pairs: pairs.reverse(), mistakes: mistakes.reverse() };
}

const middle = (values, share) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] : 0;
};

const site = await startSite();
const browser = await openBrowser();
const { page } = browser;
try {
  await page.goto(`${site.url}preview.html`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60_000 });
  const start = await page.evaluate(() => ({ ready: document.body.dataset.ready, split: window.chirp.split, hidden: window.chirp.hidden, hiddenTimes: window.chirp.hiddenTimes, isolated: window.chirp.isolated, cores: navigator.hardwareConcurrency, gpu: 'gpu' in navigator }));
  console.log(`\nThe page: ${start.split} recording, isolated ${start.isolated}, ${start.cores} cores, WebGPU ${start.gpu ? 'offered' : 'not offered'}`);
  check(start.ready === '1', 'the test page opens');

  for (const name of wanted) {
    console.log(`\n${name} model (${device})`);
    const began = Date.now();
    const watch = setInterval(async () => {
      const text = await page.evaluate(() => document.getElementById('note')?.textContent).catch(() => '');
      console.log(`      ${((Date.now() - began) / 1000).toFixed(0)} s: ${text}`);
    }, 20_000);
    let result;
    try {
      result = await page.evaluate(([index, dev]) => window.chirp.transcribe(index, dev), [NAMES[name], device]);
    } finally {
      clearInterval(watch);
    }
    writeFileSync(join(folder, `${name}-${device}.json`), JSON.stringify(result, null, 1));
    console.log(`      ${result.model} on ${result.device}, ${result.threads} thread(s); ready in ${result.loadTook.toFixed(1)} s, heard in ${result.took.toFixed(1)} s (${(truth.duration / result.took).toFixed(1)}x faster than the call)`);

    const heard = result.words;
    check(heard.length > 0, `words came back (${heard.length}; ${truth.words.length} were said)`);
    let ordered = true;
    for (let k = 1; k < heard.length; k++) if (heard[k].start < heard[k - 1].start) ordered = false;
    check(ordered, 'the words are in the order they were said');
    check(heard.every((w) => w.end > w.start && w.start >= 0 && w.end <= truth.duration + 0.5), 'every word has a sane time');

    const pairs = [];
    let wrong = 0;
    let total = 0;
    for (const speaker of ['agent', 'caller']) {
      const said = plain(truth.words.filter((w) => w.speaker === speaker));
      const got = plain(heard.filter((w) => w.speaker === speaker));
      const side = compare(said, got);
      wrong += side.wrong;
      total += said.length;
      pairs.push(...side.pairs.filter(([a, b]) => a.whole && b.whole));
      console.log(`      ${speaker}: ${side.wrong} wrong of ${said.length}${side.mistakes.length ? ': ' + side.mistakes.join(', ') : ''}`);
      console.log(`        ${heard.filter((w) => w.speaker === speaker).map((w) => w.text).join(' ')}`);
    }
    const rate = wrong / total;
    check(rate <= LIMITS[name], `few wrong words: ${wrong} of ${total} (${(rate * 100).toFixed(1)}%, limit ${(LIMITS[name] * 100).toFixed(0)}%)`);

    const startsOff = pairs.map(([a, b]) => Math.abs(a.start - b.start));
    const endsOff = pairs.map(([a, b]) => Math.abs(a.end - b.end));
    console.log(`      word starts off by: middle ${middle(startsOff, 0.5).toFixed(3)} s, 9 in 10 within ${middle(startsOff, 0.9).toFixed(3)} s, worst ${Math.max(...startsOff).toFixed(3)} s`);
    console.log(`      word ends off by:   middle ${middle(endsOff, 0.5).toFixed(3)} s, 9 in 10 within ${middle(endsOff, 0.9).toFixed(3)} s, worst ${Math.max(...endsOff).toFixed(3)} s`);
    check(middle(startsOff, 0.5) <= 0.12, 'half the words start within 0.12 s of the truth');
    check(middle(startsOff, 0.9) <= 0.3, '9 in 10 words start within 0.3 s of the truth');
    check(Math.max(...startsOff) <= 1, 'no word is more than a second off');
    check(middle(endsOff, 0.9) <= 0.35, '9 in 10 words end within 0.35 s of the truth');

    // What gets hidden must be the same private things as with the true words: the caller's name and number.
    const key = (list) => plain(list.map((text) => ({ text, start: 0, end: 0 }))).map((w) => w.token).join(' ');
    console.log(`      hidden: ${result.hidden.join(' ')}`);
    const tokens = (list) => plain(list.map((text) => ({ text, start: 0, end: 0 })));
    const off = compare(tokens(start.hidden), tokens(result.hidden));
    const allowed = name === 'fast' ? 1 : 0;
    check(off.wrong <= allowed, `the same words are hidden as with the true transcript (${key(start.hidden)})${off.mistakes.length ? ': ' + off.mistakes.join(', ') : ''}`);
    // What counts for privacy: every moment a private word really sounds is under the tone.
    const EDGE = 0.05;
    const open = [];
    for (const [from, to] of start.hiddenTimes) {
      let at = from + EDGE;
      const until = to - EDGE;
      for (const [a, b] of [...result.tones].sort((x, y) => x[0] - y[0])) if (a <= at + 0.001 && b > at) at = b;
      if (at < until) open.push(`${from.toFixed(2)}-${to.toFixed(2)} s (covered to ${at.toFixed(2)})`);
    }
    check(open.length === 0, `every private moment of the call is under the tone${open.length ? ', not covered: ' + open.join(', ') : ''}`);
    const toned = result.tones.reduce((sum, [a, b]) => sum + (b - a), 0);
    const needed = start.hiddenTimes.reduce((sum, [a, b]) => sum + (b - a), 0);
    console.log(`      tone: ${result.tones.map(([a, b]) => a.toFixed(2) + '-' + b.toFixed(2)).join(', ')} (${toned.toFixed(1)} s for ${needed.toFixed(1)} s of private words)`);
    check(toned <= needed + 3, 'the tone does not cover much more than the private words');
  }
  const bad = browser.errors.filter((e) => !/404/.test(e));
  check(bad.length === 0, `no errors on the page${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
} finally {
  await browser.close();
  await site.close();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
