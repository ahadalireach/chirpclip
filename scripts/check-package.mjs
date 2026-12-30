// The package check: builds the package, packs it the way npm would, installs that file into an empty project
// and uses it there: once from plain Node (the example in examples/), once through the TypeScript checker.
//   npm run check:package
import { execFileSync, execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// On the roomy drive, and outside the project so nothing is found by accident in a parent's node_modules.
const where = process.env.CHIRPCLIP_PACK_FOLDER ?? 'D:/tmp-chirpclip-pack';
let failed = 0;
const check = (ok, text, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}${detail ? `  (${detail})` : ''}`);
};
// npm hands its settings on to what it starts. One of them (allow-scripts, from the person's own npm file) stops an
// install into a project on newer npm versions, so it is not handed on to the commands run here.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_config_allow[-_]scripts$/i.test(name)));
const run = (command, cwd) => execSync(command, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

console.log('\nBuild and pack');
run('npm run build:lib', root);
rmSync(where, { recursive: true, force: true });
mkdirSync(where, { recursive: true });
const packed = JSON.parse(run(`npm pack --json --pack-destination "${where}"`, root))[0];
const names = packed.files.map((f) => f.path);
check(names.includes('dist/index.js') && names.includes('dist/types/index.d.ts'), 'the code and its types are in the package', `${names.length} files, ${(packed.size / 1024).toFixed(0)} kB packed`);
check(names.includes('LICENSE') && names.includes('README.md') && names.includes('dist/fonts/space-grotesk.woff2'), 'the licence, the readme and the typeface are in it');
const strays = names.filter((n) => /^(site|tests|e2e|fixtures|scripts|src|node_modules)\//.test(n) || /NOTES|\.env/.test(n));
check(strays.length === 0, 'nothing else from the project is in it', strays.slice(0, 5).join(', ') || 'clean');

console.log('\nAn empty project');
writeFileSync(join(where, 'package.json'), JSON.stringify({ name: 'empty-project', private: true, type: 'module' }, null, 2));
// A setting in the person's own npm file (allow-scripts) stops installs into a project on newer npm versions.
// The empty project gets an empty settings file of its own, so the check does not depend on the machine it runs on.
writeFileSync(join(where, 'npmrc-empty'), '');
run(`npm install "./${packed.filename}" --no-audit --no-fund --userconfig npmrc-empty`, where);
const installed = JSON.parse(readFileSync(join(where, 'node_modules/chirpclip/package.json'), 'utf8'));
check(existsSync(join(where, 'node_modules/chirpling')) && existsSync(join(where, 'node_modules/mediabunny')), 'it installs, and brings its two dependencies', `chirpclip ${installed.version}`);
const brought = readdirSync(join(where, 'node_modules')).filter((n) => !n.startsWith('.'));
check(!brought.includes('react') && !brought.includes('@huggingface'), 'and nothing from the site', brought.join(', '));

console.log('\nUsed from Node: the example');
copyFileSync(join(root, 'examples/bleep-a-call.mjs'), join(where, 'bleep-a-call.mjs'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(root, 'site/public/sample/call.mp3'), join(where, 'call.wav')]);
copyFileSync(join(root, 'site/public/sample/call.json'), join(where, 'words.json'));
const said = run('node bleep-a-call.mjs call.wav words.json out', where);
console.log(said.split('\n').slice(0, 4).map((l) => '        ' + l).join('\n'));
check(/13 words hidden/.test(said), 'the private words of the sample are found', said.trim().split('\n').at(-1));
check(said.includes('my name is ██████ ███████'), 'and covered in the captions');
check(statSync(join(where, 'out/bleeped.wav')).size > 1_000_000, 'the sound with the tones is written', `${(statSync(join(where, 'out/bleeped.wav')).size / 1e6).toFixed(1)} MB`);
const lines = JSON.parse(readFileSync(join(where, 'out/captions.json'), 'utf8'));
check(lines.length >= 10 && lines.every((l) => l.words.length && l.end > l.start), 'and the caption lines', `${lines.length} lines`);

console.log('\nUsed from TypeScript');
writeFileSync(
  join(where, 'consumer.ts'),
  `import { DEFAULT_BRAND, DEFAULT_SETTINGS, TEMPLATES, drawFrame, exportVideo, loadFonts, loadMascot, lookFor, makeClip, openRecording, templateById, withWords, type Assets, type Pcm, type Word } from 'chirpclip';

export async function clipOf(pcm: Pcm, words: Word[], canvas: HTMLCanvasElement): Promise<Blob> {
  const project = withWords(openRecording(pcm, 'call.wav'), words);
  const { clip, scene } = makeClip(project, { ...DEFAULT_SETTINGS, template: 'stage', brand: { ...DEFAULT_BRAND, name: 'Bright Smile Dental', agentName: 'Ava' } });
  await loadFonts('/fonts/space-grotesk.woff2');
  const assets: Assets = { agent: await loadMascot(lookFor('Ava')), mark: null, logo: null };
  drawFrame(canvas.getContext('2d')!, templateById('stage'), scene, 1.5, assets, canvas.width);
  const video = await exportVideo({ scene, audio: clip.audio, template: templateById('stage'), assets, onProgress: (done: number) => console.log(done) });
  return video.blob;
}
export const looks: string[] = TEMPLATES.map((t) => t.id);
`,
);
let types = '';
try {
  run(`node "${join(root, 'node_modules/typescript/bin/tsc')}" consumer.ts --noEmit --strict --target es2022 --module esnext --moduleResolution bundler --lib es2022,dom,dom.iterable`, where);
} catch (error) {
  // The video library's own type files clash with the checker's built-in ones (projects skip those with skipLibCheck).
  // What counts here: no error in this package's type files, none in the file that uses them.
  types = String(error.stdout || error.message)
    .split('\n')
    .filter((line) => /^(consumer\.ts|node_modules\/chirpclip\/)/.test(line))
    .join('\n');
}
check(types === '', 'a strict TypeScript file that uses it has no errors, its own type files included', types.split('\n').slice(0, 4).join(' | '));

console.log(failed ? `\n${failed} failed` : '\nAll pass');
process.exit(failed ? 1 : 0);
