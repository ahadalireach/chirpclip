<p align="center">
  <img src="https://chirpling.vercel.app/api/svg?seed=ava&mood=wave&size=140" width="140" alt="Ava, the mascot from the sample call, waving" />
</p>

<h1 align="center">chirpclip</h1>

<p align="center">
  Turn a voice agent call into a demo clip.<br />
  Captions word by word, both speakers on screen, every name and number bleeped.<br />
  It runs in the browser, so the recording never leaves your computer.
</p>

<p align="center">
  <a href="https://chirpclip.pages.dev"><b>Try it</b></a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#install">Install</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#what-gets-hidden">What gets hidden</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/chirpclip"><img src="https://img.shields.io/npm/v/chirpclip?color=dd5a22" alt="npm version" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/npm/l/chirpclip?color=dd5a22" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="https://chirpclip.pages.dev"><img src="https://raw.githubusercontent.com/ahadalireach/chirpclip/main/site/public/share.png" width="100%" alt="Turn a voice agent call into a demo clip: a phone showing a call as a captioned clip, with the caller's name covered" /></a>
</p>

---

A good call is the best proof a voice agent works, and a sound file is a poor way to show it. Nobody presses play on a bare recording, it does nothing on mute, and it is full of the caller's details. Chirpclip makes the version you can post.

## What it does

<p align="center">
  <img src="https://raw.githubusercontent.com/ahadalireach/chirpclip/main/docs/demo.gif" width="300" alt="A made-up call as a clip: Ava, the voice agent, and a caller on screen, captions lighting up word by word, and the caller's name covered by a bar" />
</p>

- **Captions, word by word,** timed to the speech, with the word being said lit up.
- **Private details bleeped.** Names, phone and card numbers, emails, street addresses, dates of birth and spelled-out words get a soft tone over the sound (or silence, if you prefer) and a bar over the caption. You check the result, and a click hides or shows any word.
- **Both speakers on screen.** Two channels are read as agent and caller. On a one-channel recording the two voices are told apart by pitch.
- **Five looks, three sizes.** Night, Paper, Stage, Dusk and Sand, each as 9:16, 1:1 and 16:9, with your name, colour and logo, and your own picture for the agent or the caller if you want one.
- **A mascot for your agent.** A [Chirpling](https://chirpling.vercel.app) picked from its name, that talks with the voice and blinks. The same name always gives the same one.
- **An MP4 that plays everywhere** (H.264 with AAC), written by the browser. No upload, no server, no account.

## Use the tool

Nothing to install: open [chirpclip.pages.dev](https://chirpclip.pages.dev).

1. **Drop a recording** (MP3, WAV, M4A or OGG, up to 10 minutes), or press "Try the sample call".
2. **Check the words.** Click any word to hide or show it.
3. **Make the video.** Pick a look and a size, and save the MP4.

It is free. A small "made with Chirpclip" mark sits on the clips, and Pro takes it off.

The words are found by a Whisper speech model that runs in the page. It is downloaded once (41 to 249 MB, your choice) from Hugging Face, and the code that runs it comes from jsDelivr. Neither request carries your recording. The only other one is to Polar, the payment service, and only if you enter a Pro key.

## Install

The core is also a package: plain TypeScript with no interface attached. If you already have the words with their times (most voice platforms return them with the call), you can make clips in your own app.

```bash
npm i chirpclip
```

## Use it

### In Node

Bleep a recording and get its caption lines. Nothing here needs a browser.

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, decodeWav, encodeWav, makeClip, openRecording, withWords } from 'chirpclip';

const pcm = decodeWav(readFileSync('call.wav'));
// [{ text: 'Hi,', start: 7.05, end: 7.37, speaker: 'caller' }, ...]
const words = JSON.parse(readFileSync('words.json', 'utf8'));

const project = withWords(openRecording(pcm, 'call.wav'), words, true); // private words are found here
const { clip } = makeClip(project, { ...DEFAULT_SETTINGS, pauses: 'keep' });

writeFileSync('bleeped.wav', encodeWav(clip.audio)); // the sound, with a tone over each private part
console.log(clip.lines);                             // caption lines; hidden words have `bleep: true`
```

A complete version is in [examples/bleep-a-call.mjs](examples/bleep-a-call.mjs).

### In the browser

Draw any moment on a canvas, or write the whole video.

```ts
import { DEFAULT_BRAND, DEFAULT_SETTINGS, drawFrame, exportVideo, loadFonts, loadMascot, lookFor, makeClip, openRecording, templateById, withWords } from 'chirpclip';
import font from 'chirpclip/fonts/space-grotesk.woff2?url'; // Vite; any bundler that gives you the file's address works

const project = withWords(openRecording(pcm, 'call.mp3'), words, true);
const brand = { ...DEFAULT_BRAND, name: 'Bright Smile Dental', agentName: 'Ava' };
const { clip, scene } = makeClip(project, { ...DEFAULT_SETTINGS, template: 'stage', format: 'vertical', brand });

await loadFonts(font);
const assets = { agent: await loadMascot(lookFor('Ava')), mark: null, logo: null };
const look = templateById('stage');

drawFrame(canvas.getContext('2d'), look, scene, 8.6, assets, canvas.width); // one moment, at any size
const video = await exportVideo({ scene, audio: clip.audio, template: look, assets, onProgress: (done) => console.log(done) });
// video.blob is the MP4 (WebM in a browser that cannot write H.264)
```

`pcm` is the decoded sound: `{ sampleRate, channels: Float32Array[] }`. In a browser, `AudioContext.decodeAudioData` gives you that from any file the browser can play.

The same scene and the same time always give the same picture, so a small preview and the full export break their lines in the same places.

## What gets hidden

| | Found when |
|---|---|
| Names | after "my name is", "speaking with", "is this", a title, and the like. The agent's own name and the business name stay |
| Long numbers | 5 digits or more, also spoken digit by digit, with "double" and "triple" |
| Short codes | a PIN, a zip code, "the last four", within a few seconds of being asked for |
| Emails | written, or spoken as "john dot smith at gmail dot com" |
| Street addresses | house number, street name and unit |
| Dates of birth | after "date of birth", "birthday", "born", and when the agent reads one back |
| Spelled-out words | "B as in boy", "J, O, H, N" |

Prices, times and percentages are left alone.

**Read this before you rely on it.** The rules work on English and lean on the capital letters a speech model writes. They can miss things. The review step exists so that a person reads every clip before it is shared. Treat it as a careful first pass, not a guarantee.

## Develop

```bash
npm install
npm run dev          # the tool, on http://localhost:5173
```

- `src/`: the core. Sound maths, words to caption lines, the privacy rules, the clip timeline, the five looks drawn on Canvas 2D, and the video writer. Tested in Node.
- `site/`: the tool and the page around it. React, Tailwind, shadcn/ui components and Motion.
- `tests/`: unit tests. `e2e/`: checks that drive a real browser from a recording to a finished MP4 and inspect the file.

```
npm test             # unit tests
npm run typecheck
npm run build        # the site, in site/dist
npm run build:lib    # the package, in dist
npm run e2e:app      # the whole tool in a real browser (needs Microsoft Edge and ffmpeg)
```

The site needs two headers to let the speech model use every processor core (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`). They are in `site/public/_headers`, which Cloudflare Pages and Netlify read.

## Thanks to

- [Whisper](https://github.com/openai/whisper), run in the page with [Transformers.js](https://github.com/huggingface/transformers.js), for the words.
- [Mediabunny](https://mediabunny.dev) for writing the video file.
- [Chirpling](https://chirpling.vercel.app) for the faces.
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) for the typeface (SIL Open Font License).
- [shadcn/ui](https://ui.shadcn.com), [Motion Primitives](https://motion-primitives.com), [Hirael](https://hirael.com) and [Lucide](https://lucide.dev) for the interface parts.

The sample call is made up, spoken by computer voices.

If Chirpclip saves you an evening of video editing, a star on [GitHub](https://github.com/ahadalireach/chirpclip) helps other people find it.

## License

MIT © [Ahad Ali](https://ahadali.netlify.app)
