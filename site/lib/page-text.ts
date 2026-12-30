/* The words of the page that search engines and assistants also get (see site/prerender.tsx). One copy, so they never disagree. */

/** The longest recording taken, in minutes. A demo clip is short, and listening takes about a third of the recording's length. */
export const LONGEST = 10;

export const STEPS: [title: string, text: string][] = [
  ['Drop the recording', 'Best with the agent on one channel and the caller on the other. One channel works too: the two voices are told apart.'],
  ['Check the words', 'Names, numbers and emails are already found and bleeped. Click any word to hide or show it, and fix a line that was heard wrong.'],
  ['Make the video', 'Pick a look and a size, add your name, colour and logo, and save an MP4 that plays everywhere.'],
];

export const HIDDEN: [what: string, how: string][] = [
  ['Names', 'after "my name is", "speaking with", "is this" and the like'],
  ['Long numbers', 'phone, card and account numbers, also spoken digit by digit'],
  ['Short codes', 'a PIN, a zip code or "the last four", right after one is asked for'],
  ['Emails', 'written, or spoken as "john dot smith at..."'],
  ['Street addresses', 'house number, street and unit'],
  ['Dates of birth', 'and the agent reading one back'],
  ['Spelled-out words', '"B as in boy", "J, O, H, N"'],
];

export const QUESTIONS: [question: string, answer: string][] = [
  ['Which recordings work?', `Any call you can save as MP3, WAV, M4A or OGG, up to ${LONGEST} minutes. It is best when the agent is on one channel and the caller on the other, which many voice platforms can do. With one channel the speakers are worked out from the talk, and a click fixes a line that is wrong.`],
  ['How long does it take?', 'The first visit downloads the speech model. After that, listening takes about a third to a half of the recording’s length on a laptop, and writing the video takes about as long as the clip.'],
  ['Can the clip be shorter than the call?', 'Yes. Pick the line it starts on and the line it ends on. Long pauses can be shortened too.'],
  ['What if a word is wrong?', 'Fix the text of any line, switch who said it, or take back the last change with Ctrl+Z. The clip follows as you go.'],
  ['Which languages?', 'English for now.'],
  ['Which browsers?', 'It is made for a computer and tested in Chrome and Edge. The video is an MP4 that plays everywhere.'],
];
