// Run at build time only (scripts/after-build.mjs), never in the browser. It gives crawlers that do not run scripts
// the same page a visitor gets, and writes the files that search engines and assistants look for.
import { createHash } from 'node:crypto';
import { MotionConfig } from 'motion/react';
import { renderToString } from 'react-dom/server';
import { MODELS } from '../src/asr/models';
import { version } from '../package.json';
import { App } from './App';
import { HIDDEN, LONGEST, QUESTIONS, STEPS } from './lib/page-text';

const SITE: string = import.meta.env.VITE_SITE_URL;
const REPO = 'https://github.com/ahadalireach/chirpclip';
const ABOUT = 'Chirpclip is a free, open source (MIT) web tool that turns a voice agent call recording into a short captioned video (MP4). Captions light up word by word, both speakers are on screen, and names, numbers and other private details are bleeped in the sound and covered in the captions. Everything runs in the browser: the recording is never uploaded.';
const SKILL = '.well-known/agent-skills/chirpclip/SKILL.md';

const sizes = MODELS.map((m) => m.megabytes);
const model = `${Math.min(...sizes)} to ${Math.max(...sizes)} MB`;

function schema(): string {
  const person = 'https://ahadali.netlify.app/#ahad';
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE}/#site`, url: `${SITE}/`, name: 'Chirpclip', inLanguage: 'en', publisher: { '@id': person } },
      {
        '@type': 'WebApplication',
        '@id': `${SITE}/#app`,
        name: 'Chirpclip',
        url: `${SITE}/`,
        description: ABOUT,
        image: `${SITE}/share.png`,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Any computer with Chrome or Edge',
        browserRequirements: 'Requires JavaScript',
        softwareVersion: version,
        license: 'https://opensource.org/license/mit',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: ['Captions timed word by word', 'Names, numbers, emails and addresses bleeped', 'Both speakers on screen', 'Five looks', '9:16, 1:1 and 16:9 sizes', 'MP4 export in the browser', 'No upload and no account'],
        author: { '@id': person },
        sameAs: [REPO, 'https://www.npmjs.com/package/chirpclip'],
      },
      { '@type': 'Person', '@id': person, name: 'Ahad Ali', url: 'https://ahadali.netlify.app/', sameAs: ['https://github.com/ahadalireach'] },
      { '@type': 'FAQPage', '@id': `${SITE}/#questions`, mainEntity: QUESTIONS.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) },
    ],
  }).replaceAll('<', '\\u003c');
}

/** The built index.html with the page and its facts in it. The script draws the same page over it. */
export function page(html: string): string {
  const empty = '<div id="app"></div>';
  if (!html.includes(empty) || !html.includes('</head>')) throw new Error('index.html changed: there is no empty #app to fill.');
  const body = renderToString(
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>,
  );
  return html.replace('</head>', () => `  <script type="application/ld+json">${schema()}</script>\n  </head>`).replace(empty, () => `<div id="app">${body}</div>`);
}

const markdown = () => `# Chirpclip

> ${ABOUT} Made by Ahad Ali (https://ahadali.netlify.app).

Use it to show that a voice agent works: in a LinkedIn or X post, a Short, a landing page or a pitch. A bare sound file does nothing on mute and is full of the caller's details.

## How it works

${STEPS.map(([title, text], i) => `${i + 1}. **${title}.** ${text}`).join('\n')}

There is a sample call to try, with nothing to download and no account.

## What gets bleeped

${HIDDEN.map(([what, how]) => `- ${what}: ${how}`).join('\n')}

Left alone: prices, times, percentages, the agent's own name and the business name. It can miss things, so a person should read the words before sharing a clip.

## Facts

- Input: MP3, WAV, M4A or OGG, up to ${LONGEST} minutes. English only for now.
- Output: MP4 (H.264 and AAC) in 9:16, 1:1 or 16:9, in five looks: Night, Paper, Stage, Dusk, Sand.
- The voices in the clip are the original ones. The character on screen is a drawing, and it can be swapped for a logo.
- Privacy: no server, no upload, no account, no cookies, no tracking. The speech model (${model}, Whisper) is downloaded once from Hugging Face, and the code that runs it from jsDelivr.
- Price: free, with a small "made with Chirpclip" mark on the clips.
- Works in Chrome and Edge on a computer.

## Questions

${QUESTIONS.map(([question, answer]) => `### ${question}\n\n${answer}`).join('\n\n')}

## For developers

The core is an npm package without any interface: \`npm i chirpclip\`. With words and their times it can bleep a recording in Node, and draw or export the video in a browser.

## Links

- The tool: ${SITE}/
- Source code: ${REPO}
- npm: https://www.npmjs.com/package/chirpclip
- README with code examples: https://raw.githubusercontent.com/ahadalireach/chirpclip/main/README.md
- Skill for coding assistants: ${SITE}/${SKILL}
`;

/** Everything else: path in the uploaded folder → text. */
export function files(skill: Uint8Array): Record<string, string> {
  const text = markdown();
  return {
    'index.md': text,
    'llms.txt': text,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${SITE}/</loc>\n    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>\n  </url>\n</urlset>\n`,
    '.well-known/agent-skills/index.json': `${JSON.stringify(
      {
        $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
        skills: [
          {
            name: 'chirpclip',
            type: 'skill-md',
            description: 'Turn a voice agent call recording into a captioned demo clip, or bleep private details out of a call in code.',
            url: `${SITE}/${SKILL}`,
            digest: `sha256:${createHash('sha256').update(skill).digest('hex')}`,
          },
        ],
      },
      null,
      2,
    )}\n`,
  };
}
