// The built-site check: serves the folder that gets uploaded (site/dist), the way a static host would, and goes
// through it in a real browser: sample call → video file, then a one-channel recording through the speech model.
// It also lists every outside address the page asked for, so the privacy text can say exactly what leaves the computer.
//   npm run build && node e2e/built.mjs
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { openBrowser, out, root } from './lib.mjs';

const dist = join(root, 'site', 'dist');
const folder = join(out, 'built');
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};

/** The headers file the host reads (Cloudflare Pages and Netlify use the same form): lines under "/*". */
function hostHeaders() {
  const file = join(dist, '_headers');
  if (!existsSync(file)) return {};
  const found = {};
  let all = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) all = line.trim() === '/*';
    else if (all) {
      const at = line.indexOf(':');
      if (at > 0) found[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return found;
}

const headers = hostHeaders();
const missing = [];
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = normalize(join(dist, path));
  if (!file.startsWith(dist)) return response.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    missing.push(path);
    return response.writeHead(404, headers).end('Not found');
  }
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': statSync(file).size, ...headers });
  createReadStream(file).pipe(response);
});
await new Promise((done) => server.listen(5184, '127.0.0.1', done));
const url = 'http://127.0.0.1:5184/';

const browser = await openBrowser({ viewport: { width: 1360, height: 900 } });
const { page } = browser;
/** Every address asked for that is not this site: host → how many requests, how many bytes came back. */
const outside = new Map();
browser.context.on('response', async (response) => {
  const address = new URL(response.url());
  // Only the web counts: the browser's own pages (its downloads list, for one) are not requests by this site.
  if (address.host === '127.0.0.1:5184' || (address.protocol !== 'http:' && address.protocol !== 'https:')) return;
  const entry = outside.get(address.host) ?? { requests: 0, paths: new Set() };
  entry.requests++;
  entry.paths.add(address.pathname.split('/').slice(-1)[0]);
  outside.set(address.host, entry);
});

try {
  console.log('\nThe folder that gets uploaded');
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else files.push({ file: file.slice(dist.length + 1).replaceAll('\\', '/'), size: statSync(file).size });
    }
  };
  walk(dist);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const biggest = files.toSorted((a, b) => b.size - a.size)[0];
  check(biggest.size < 25 * 1024 * 1024, 'no file is over the 25 MB a static host allows', `biggest: ${biggest.file}, ${(biggest.size / 1e6).toFixed(1)} MB`);
  console.log(`        ${files.length} files, ${(total / 1e6).toFixed(1)} MB in all`);
  check('Cross-Origin-Opener-Policy' in headers && 'Cross-Origin-Embedder-Policy' in headers, 'the headers file asks for an isolated page', JSON.stringify(headers));

  console.log('\nThe page');
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  check(await page.evaluate(() => crossOriginIsolated), 'the page is isolated, so the speech model can use every core');
  check((await page.title()).includes('Chirpclip'), 'the page has its title', await page.title());
  await page.screenshot({ path: join(folder, '1-start.png') });

  console.log('\nSample call → video file');
  await page.getByTestId('sample').click();
  await page.getByTestId('export').waitFor({ timeout: 60_000 });
  check((await page.getByTestId('line').count()) >= 10, 'the sample call opens');
  const waiting = page.waitForEvent('download', { timeout: 300_000 });
  await page.getByTestId('export').click();
  const download = await waiting;
  const video = join(folder, download.suggestedFilename());
  await download.saveAs(video);
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video], { encoding: 'utf8' }));
  const codecs = info.streams.map((s) => s.codec_name).join(' + ');
  check(codecs === 'h264 + aac', 'the video file is made', `${codecs}, ${Number(info.format.duration).toFixed(1)} s, ${(statSync(video).size / 1e6).toFixed(1)} MB`);
  const before = [...outside.keys()];
  check(before.length === 0, 'nothing outside this site was asked for so far', before.join(', ') || 'none');

  console.log('\nA one-channel recording, through the speech model');
  await page.getByTestId('another').click();
  await page.getByTestId('file').setInputFiles(join(root, 'fixtures', 'demo-call-mono.mp3'));
  await page.getByTestId('busy').waitFor({ timeout: 20_000 });
  const started = Date.now();
  await page.getByTestId('export').waitFor({ timeout: 600_000 });
  const lines = await page.getByTestId('line').count();
  check(lines >= 10, 'the recording is heard and split into lines', `${lines} lines in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  check((await page.getByTestId('hidden-count').innerText()).includes('hidden'), 'private words are found', (await page.getByTestId('hidden-count').innerText()).slice(0, 40));
  await page.screenshot({ path: join(folder, '2-heard.png') });

  console.log('\nWhat left this site');
  for (const [host, entry] of outside) console.log(`        ${host}  ${entry.requests} requests  ${[...entry.paths].slice(0, 8).join(', ')}`);
  const hosts = [...outside.keys()];
  const known = (host) => host === 'huggingface.co' || host.endsWith('.huggingface.co') || host.endsWith('.hf.co') || host === 'cdn.jsdelivr.net';
  check(hosts.every(known), 'only the model host and the runtime host were asked', hosts.join(', ') || 'none');
  check(missing.length === 0, 'no file was asked for that is not in the folder', missing.join(', ') || 'none');
  const errors = browser.errors.filter((e) => !/favicon/.test(e));
  check(errors.length === 0, 'no errors on the page', errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.log(' FAIL  the check stopped:', String(error).slice(0, 400));
  await page.screenshot({ path: join(folder, 'stopped.png') }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : '\nAll pass');
process.exit(failed ? 1 : 0);
