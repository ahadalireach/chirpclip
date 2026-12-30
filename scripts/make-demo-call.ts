// Makes the demo call used in development, in tests and as the sample on the site.
// It is made up: no real caller, and the phone number is from a range kept for fiction.
// Two Windows voices, the agent on the left channel and the caller on the right, the caller filtered like a phone line.
// The voices report when each word starts, so the script also writes exact word times.
// Needs Windows (System.Speech) and ffmpeg. Run: npm run fixtures
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { envelope } from '../src/audio/pcm';
import { speechSpans } from '../src/audio/silence';
import { decodeWav, encodeWav } from '../src/audio/wav';
import type { Speaker, Word } from '../src/types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = join(root, 'fixtures');
const sample = join(root, 'site', 'public', 'sample');
const parts = join(fixtures, 'parts');

const VOICES: Record<Speaker, string> = { agent: 'Microsoft Zira Desktop', caller: 'Microsoft David Desktop' };
const RATE = 16000;
const BUSINESS = 'Bright Smile Dental';
const AGENT = 'Ava';

/**
 * [speaker, text, quiet after it in seconds]
 * The quiet after a caller line is the agent's answer time (about a second, as on a real agent call);
 * the long one is the agent looking something up.
 */
const LINES: [Speaker, string, number][] = [
  ['agent', `Thank you for calling ${BUSINESS}. This is ${AGENT}. How can I help you today?`, 0.6],
  ['caller', 'Hi, my name is Daniel Brooks. Can I move my cleaning to Friday?', 0.9],
  ['agent', 'Of course, Daniel. One moment while I check the schedule.', 2.6],
  ['agent', "I have Friday at ten thirty, or two o'clock. Which works better?", 0.65],
  ['caller', "Two o'clock, please.", 0.95],
  ['agent', 'Done. What is the best phone number for the confirmation?', 0.6],
  ['caller', "It's four one five, five five five, zero one four two.", 1.0],
  ['agent', 'Got it. You are booked for Friday at two. Is there anything else?', 0.55],
  ['caller', "No, that's all. Thank you!", 0.85],
  ['agent', "You're welcome. Have a great day!", 0.6],
];
/** Quiet before the first word. */
const LEAD = 0.4;

rmSync(parts, { recursive: true, force: true });
mkdirSync(parts, { recursive: true });
mkdirSync(sample, { recursive: true });

// 1. Speak every line to its own WAV file, and note when each word starts.
const jobs = LINES.map(([speaker, text], i) => ({ voice: VOICES[speaker], text, file: join(parts, `${String(i).padStart(2, '0')}-${speaker}.wav`) }));
writeFileSync(join(parts, 'jobs.json'), JSON.stringify(jobs));
const quote = (path: string) => `'${path.replace(/'/g, "''")}'`;
writeFileSync(
  join(parts, 'speak.ps1'),
  `
Add-Type -AssemblyName System.Speech
# Asking for the format by name keeps the word times in step with the sound that is written.
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${RATE}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$jobs = Get-Content -Raw -Encoding UTF8 ${quote(join(parts, 'jobs.json'))} | ConvertFrom-Json
$all = @()
foreach ($job in $jobs) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($job.voice)
  $s.Rate = 0
  $s.SetOutputToWaveFile($job.file, $format)
  $id = 'speak' + [guid]::NewGuid().ToString('N')
  Register-ObjectEvent -InputObject $s -EventName SpeakProgress -SourceIdentifier $id
  $s.Speak($job.text)
  $s.SetOutputToNull()
  $marks = @(Get-Event -SourceIdentifier $id | ForEach-Object { [pscustomobject]@{ at = $_.SourceEventArgs.AudioPosition.TotalSeconds; pos = $_.SourceEventArgs.CharacterPosition } })
  Get-Event -SourceIdentifier $id | Remove-Event
  Unregister-Event -SourceIdentifier $id
  $s.Dispose()
  $all += [pscustomobject]@{ marks = $marks }
}
ConvertTo-Json -InputObject $all -Depth 5 -Compress | Set-Content -Encoding UTF8 ${quote(join(parts, 'marks.json'))}
`,
);
execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(parts, 'speak.ps1')], { stdio: 'inherit' });
const marks = JSON.parse(readFileSync(join(parts, 'marks.json'), 'utf8').replace(/^\uFEFF/, '')) as { marks: { at: number; pos: number }[] }[];

// 2. Trim the nothing the voices leave before and after each line, and put the lines on a timeline.
const lines: { speaker: Speaker; text: string; start: number; end: number }[] = [];
const words: Word[] = [];
const placed: { speaker: Speaker; at: number; samples: Float32Array }[] = [];
let t = LEAD;
for (const [i, [speaker, text, pause]] of LINES.entries()) {
  const raw = decodeWav(readFileSync(jobs[i].file));
  if (raw.sampleRate !== RATE) throw new Error(`Expected ${RATE} Hz from the voice, got ${raw.sampleRate}`);
  const all = raw.channels[0];
  let first = 0;
  let last = all.length - 1;
  while (first < all.length && Math.abs(all[first]) < 0.003) first++;
  while (last > first && Math.abs(all[last]) < 0.003) last--;
  first = Math.max(0, first - Math.round(0.03 * RATE));
  last = Math.min(all.length - 1, last + Math.round(0.03 * RATE));
  const samples = all.slice(first, last + 1);
  const trimmed = first / RATE;
  const length = samples.length / RATE;

  // Word times: each mark belongs to the word (split at spaces) its character position falls in.
  const tokens = text.split(' ');
  const starts: number[] = new Array(tokens.length).fill(Number.NaN);
  let cursor = 0;
  const bounds = tokens.map((token) => {
    const from = cursor;
    cursor += token.length + 1;
    return { from, to: cursor };
  });
  for (const mark of [...marks[i].marks].sort((a, b) => a.pos - b.pos)) {
    const k = bounds.findIndex((b) => mark.pos >= b.from && mark.pos < b.to);
    if (k >= 0 && Number.isNaN(starts[k])) starts[k] = Math.max(0, mark.at - trimmed);
  }
  if (starts.some((s) => Number.isNaN(s))) throw new Error(`The voice gave no time for a word in: ${text}`);
  // A word ends when the next one starts, or sooner when the voice goes quiet (the pause after a sentence).
  const spans = speechSpans(envelope(samples, RATE), { minSilence: 0.12, pad: 0.02 });
  for (const [k, token] of tokens.entries()) {
    const start = starts[k];
    const next = k + 1 < tokens.length ? starts[k + 1] : length;
    const span = spans.find((s) => start >= s.start - 0.05 && start < s.end);
    const end = Math.max(start + 0.06, Math.min(next, span ? span.end : next));
    words.push({ text: token, start: round(t + start), end: round(t + end), speaker });
  }

  lines.push({ speaker, text, start: round(t), end: round(t + length) });
  placed.push({ speaker, at: Math.round(t * RATE), samples });
  t += length + pause;
}
const duration = round(t);

// 3. One channel per speaker.
const total = Math.round(duration * RATE);
const channels = { agent: new Float32Array(total), caller: new Float32Array(total) };
for (const part of placed) channels[part.speaker].set(part.samples.subarray(0, Math.max(0, total - part.at)), part.at);
const dry = join(parts, 'dry.wav');
writeFileSync(dry, encodeWav({ sampleRate: RATE, channels: [channels.agent, channels.caller] }));

// The caller sounds like a phone line: narrow and a little quieter.
const stereo = join(fixtures, 'demo-call-stereo.wav');
const phone = '[0:a]channelsplit=channel_layout=stereo[agent][line];[line]highpass=f=300,lowpass=f=3400,volume=0.8[caller];[agent][caller]join=inputs=2:channel_layout=stereo[out]';
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', dry, '-filter_complex', phone, '-map', '[out]', '-ar', String(RATE), '-c:a', 'pcm_s16le', stereo], { stdio: 'inherit' });

// 4. The same call as a one-channel MP3, the way many platforms export it.
const mono = join(fixtures, 'demo-call-mono.mp3');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', stereo, '-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-ar', String(RATE), '-b:a', '48k', mono], { stdio: 'inherit' });

// 5. The sample for the site: a small two-channel MP3 (channels kept apart) and its transcript.
const sampleAudio = join(sample, 'call.mp3');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', stereo, '-ar', '32000', '-b:a', '80k', '-joint_stereo', '0', sampleAudio], { stdio: 'inherit' });

const note = 'Made-up call. Line and word times are exact: they come from the voices that spoke it.';
writeFileSync(
  join(fixtures, 'demo-call.truth.json'),
  JSON.stringify({ note, sampleRate: RATE, duration, business: BUSINESS, agentName: AGENT, channels: { agent: 0, caller: 1 }, lines, words }, null, 2) + '\n',
);
writeFileSync(
  join(sample, 'call.json'),
  JSON.stringify({
    note,
    business: BUSINESS,
    agentName: AGENT,
    duration,
    agentChannel: 0,
    // [text, start, end, 0 for the agent or 1 for the caller]
    words: words.map((w) => [w.text, w.start, w.end, w.speaker === 'agent' ? 0 : 1]),
  }) + '\n',
);
rmSync(parts, { recursive: true, force: true });
console.log(`demo call: ${duration} s, ${lines.length} lines, ${words.length} words`);
console.log(' ', stereo, '\n ', mono, '\n ', sampleAudio);

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}
