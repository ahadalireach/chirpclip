/*
 * The package's front door: everything needed to turn a call recording and its words into a captioned clip.
 *
 *   recording + words → openRecording, withWords     (private words are found and marked)
 *   → makeClip                                        (the sound with tones, the captions, the scene)
 *   → drawFrame on any canvas, or exportVideo         (a picture of any moment, or the whole MP4)
 *
 * Only `loadMascot`, `loadFonts` and `exportVideo` need a browser. The rest is plain data and runs anywhere.
 */

export { PRODUCT } from './product';
export type { BleepReason, Line, Pcm, Span, Speaker, Word } from './types';

// One recording and the changes a person can make to it.
export {
  DEFAULT_SETTINGS,
  clipFrom,
  cutClip,
  editLine,
  flipLine,
  hiddenCount,
  linesOf,
  makeClip,
  mixFor,
  nameFrom,
  openRecording,
  rangeOver,
  sceneFor,
  swapSides,
  toggleWord,
  withWords,
  type Project,
  type Settings,
} from './app/project';

// Words and lines.
export { fromChunks, plain, spreadWords, type TimedChunk } from './transcript/words';
export { lineOf, swapSpeakers, textOf, toLines, type LineOptions } from './transcript/lines';

// What is private, and where the tone goes.
export { bleepSpans, markPrivate, type BleepSpanOptions } from './privacy/detect';

// Sound.
export { applyBleeps, type BleepOptions } from './audio/bleep';
export { inspectChannels, type ChannelReport } from './audio/channels';
export { bars, clonePcm, durationOf, envelope, levelAt, normalizeGain, peakLevel, resample, toMono, type Envelope } from './audio/pcm';
export { mergeSpans, speechSpans, totalLength, type SpeechOptions } from './audio/silence';
export { decodeWav, encodeWav } from './audio/wav';

// Two voices on one channel.
export { tellApart, type Apart, type ApartOptions } from './speakers/apart';

// The clip: a stretch of the call, pauses shortened, tones in.
export { buildClip, finishClip, mixClip, type Clip, type ClipChoices, type ClipMix, type ClipSource, type Cover } from './clip/build';
export { PAUSES, mapTime, planCut, sourceTime, type Cut, type CutOptions } from './clip/timeline';

// The picture.
export { DEFAULT_BRAND, FORMATS, FPS, TEMPLATES, buildScene, drawFrame, loadMascot, lookFor, mascotFrames, templateById } from './render';
export type { Assets, Brand, Ctx, Format, MascotLook, MascotPictures, Scene, SceneOptions, Template } from './render';
export { loadFonts } from './render/fonts';

// The video file (browser only).
export { exportVideo, isAbort, recipes, type Container, type ExportOptions, type ExportResult, type Recipe } from './export/video';
export { fileName } from './export/plan';
