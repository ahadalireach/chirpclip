// Runs after "vite build": tidies the folder that gets uploaded (site/dist).
//
// The speech library fetches its runtime (a 28 MB .wasm file) from cdn.jsdelivr.net when it runs, yet the bundler
// also copies that file into the build. The copy is never asked for (e2e/built.mjs checks that), and at 28 MB it is
// over the 25 MB a file may be on Cloudflare Pages. So it is removed here.
import { readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'dist');
const assets = join(dist, 'assets');

for (const name of readdirSync(assets)) {
  if (/^ort-wasm.*\.wasm$/.test(name)) {
    const size = statSync(join(assets, name)).size;
    rmSync(join(assets, name));
    console.log(`removed assets/${name} (${(size / 1e6).toFixed(1)} MB, fetched from the runtime host instead)`);
  }
}

let total = 0;
let biggest = { name: '', size: 0 };
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    const info = statSync(file);
    if (info.isDirectory()) walk(file);
    else {
      total += info.size;
      if (info.size > biggest.size) biggest = { name: file.slice(dist.length + 1).replaceAll('\\', '/'), size: info.size };
    }
  }
};
walk(dist);
console.log(`site/dist: ${(total / 1e6).toFixed(1)} MB in all, biggest file ${biggest.name} (${(biggest.size / 1e6).toFixed(2)} MB)`);
if (biggest.size > 25 * 1024 * 1024) {
  console.error('A file is over 25 MB: Cloudflare Pages will refuse it.');
  process.exit(1);
}
