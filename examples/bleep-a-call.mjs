// Bleeps the private parts of a call recording, in Node, with no browser.
//
//   node bleep-a-call.mjs call.wav words.json [out-folder]
//
// call.wav    the recording. Best with the agent on one channel and the caller on the other.
// words.json  every word with its times in seconds: [{ "text": "Hi,", "start": 7.05, "end": 7.37, "speaker": "caller" }, ...]
//             (most voice platforms give this with the call; the sample call's own short form is read too)
//
// It writes bleeped.wav (a tone over every name, number, email and address) and captions.json
// (the lines, with the hidden words marked), and prints the call the way the captions will show it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, decodeWav, encodeWav, hiddenCount, makeClip, openRecording, withWords } from 'chirpclip';

const [recording, wordsFile, folder = '.'] = process.argv.slice(2);
if (!recording || !wordsFile) {
  console.error('Use: node bleep-a-call.mjs call.wav words.json [out-folder]');
  process.exit(1);
}

const pcm = decodeWav(readFileSync(recording));
const given = JSON.parse(readFileSync(wordsFile, 'utf8'));
// The sample call keeps its words short: ["Hi,", 7.05, 7.37, 1] with 0 for the agent.
const words = (Array.isArray(given) ? given : given.words).map((w) => (Array.isArray(w) ? { text: w[0], start: w[1], end: w[2], speaker: w[3] === 0 ? 'agent' : 'caller' } : w));

// Open the recording, hand it the words (this is where private words are found), and build the clip.
const project = withWords(openRecording(pcm, recording), words, true);
const { clip } = makeClip(project, { ...DEFAULT_SETTINGS, pauses: 'keep' });

mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, 'bleeped.wav'), encodeWav(clip.audio));
writeFileSync(join(folder, 'captions.json'), JSON.stringify(clip.lines, null, 2));

for (const line of clip.lines) {
  const text = line.words.map((word) => (word.bleep ? '█'.repeat(word.text.length) : word.text)).join(' ');
  console.log(`${line.start.toFixed(1).padStart(6)}  ${line.speaker.padEnd(6)}  ${text}`);
}
const { hidden } = hiddenCount(project);
console.log(`\n${hidden} words hidden, ${clip.bleeps.length} tones, ${clip.duration.toFixed(1)} s. Wrote bleeped.wav and captions.json to ${folder}`);
