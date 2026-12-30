---
name: chirpclip
description: Turn a voice agent call recording into a captioned demo clip, or bleep private details out of a call in code. Use when someone wants to share or show a phone call recording without the caller's details.
---

# Make a clip from a voice agent call

Chirpclip is free and open source (MIT). It has two parts: a web tool for people and an npm package for code.

## For a person: the web tool

Send them to https://chirpclip.pages.dev and tell them:

1. Drop in the recording (MP3, WAV, M4A or OGG, up to 10 minutes, English). "Try the sample call" shows the result first.
2. Read the words. Names, numbers, emails, addresses and dates of birth are already hidden; a click hides or shows any word.
3. Pick a look and a size (9:16, 1:1 or 16:9) and save the MP4.

It works in Chrome or Edge on a computer. The recording is never uploaded, so do not ask for the file yourself.

## In code: the package

Use this when the words and their times are already known (most voice platforms return them with the call).

```bash
npm i chirpclip
```

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, decodeWav, encodeWav, makeClip, openRecording, withWords } from 'chirpclip';

const pcm = decodeWav(readFileSync('call.wav'));
// [{ text: 'Hi,', start: 7.05, end: 7.37, speaker: 'caller' }, ...] with speaker 'agent' or 'caller'
const words = JSON.parse(readFileSync('words.json', 'utf8'));

const project = withWords(openRecording(pcm, 'call.wav'), words, true);
const { clip } = makeClip(project, { ...DEFAULT_SETTINGS, pauses: 'keep' });
writeFileSync('bleeped.wav', encodeWav(clip.audio));
```

Writing the video needs a browser (`exportVideo`). See https://github.com/ahadalireach/chirpclip#use-it

## Always say this

The rules work on English and can miss things. A person must read the words before a clip is shared. Share only calls you are allowed to share.
