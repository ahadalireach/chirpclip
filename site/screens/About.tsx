import { AppWindow, Check, Clapperboard, CloudOff, Download, FileAudio, HardDrive, LockKeyhole, Play, TextSearch, Upload, X, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { MODELS } from '../../src/asr/models';
import { PRODUCT } from '../../src/product';
import { Mark } from '@/components/Mark';
import { InView } from '@/components/motion/in-view';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { EdgeLight } from '@/components/EdgeLight';
import { SpotlightCard } from '@/components/ui/spotlight-card';
import { useShowcase } from '@/lib/showcase';
import { cn } from '@/lib/utils';

const STEPS: [LucideIcon, string, string][] = [
  [FileAudio, 'Drop the recording', 'Best with the agent on one channel and the caller on the other. One channel works too: the two voices are told apart.'],
  [TextSearch, 'Check the words', 'Names, numbers and emails are already found and bleeped. Click any word to hide or show it, and fix a line that was heard wrong.'],
  [Clapperboard, 'Make the video', 'Pick a look and a size, add your name, colour and logo, and save an MP4 that plays everywhere.'],
];

const COMPARE: [string, string, string][] = [
  ['On mute, in a feed', 'Nothing happens', 'The captions carry it, word by word'],
  ['Who is speaking', 'You have to guess', 'Both sides on screen, and you see who is talking'],
  ["The caller's details", 'All still in there', 'A tone over the sound, a bar over the caption'],
  ['Whose work it is', 'A file name', 'Your name, colour and logo on every frame'],
];

const HIDDEN = [
  ['Names', 'after "my name is", "speaking with", "is this" and the like'],
  ['Long numbers', 'phone, card and account numbers, also spoken digit by digit'],
  ['Short codes', 'a PIN, a zip code or "the last four", right after one is asked for'],
  ['Emails', 'written, or spoken as "john dot smith at..."'],
  ['Street addresses', 'house number, street and unit'],
  ['Dates of birth', 'and the agent reading one back'],
  ['Spelled-out words', '"B as in boy", "J, O, H, N"'],
];

const smallest = Math.min(...MODELS.map((m) => m.megabytes));
const largest = Math.max(...MODELS.map((m) => m.megabytes));

/** Everything under the first screen: how it goes, why a clip, what is hidden, where the recording goes. */
export function About({ onOpen, longest }: { onOpen: (file: 'sample') => void; longest: number }) {
  const sample = useShowcase();
  const top = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const QUESTIONS: [string, ReactNode][] = [
    [
      'Which recordings work?',
      <>
        Any call you can save as MP3, WAV, M4A or OGG, up to {longest} minutes. It is best when the agent is on one channel and the caller on the other, which many voice platforms can do. With one channel the speakers are worked out from the talk, and a click fixes a line that is wrong.
      </>,
    ],
    ['How long does it take?', <>The first visit downloads the speech model. After that, listening takes about a third to a half of the recording&rsquo;s length on a laptop, and writing the video takes about as long as the clip.</>],
    ['Can the clip be shorter than the call?', <>Yes. Pick the line it starts on and the line it ends on. Long pauses can be shortened too.</>],
    ['What if a word is wrong?', <>Fix the text of any line, switch who said it, or take back the last change with Ctrl+Z. The clip follows as you go.</>],
    ['Which languages?', <>English for now.</>],
    ['Which browsers?', <>It is made for a computer and tested in Chrome and Edge. The video is an MP4 that plays everywhere.</>],
  ];

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5">
      <Section id="how" eyebrow="How it works" title="From a recording to a clip in three steps.">
        <ol className="grid gap-6 px-4 md:grid-cols-3 md:gap-8 md:px-0">
          {STEPS.map(([Icon, title, text], i) => (
            <li key={title}>
              <SpotlightCard>
                <div className="relative z-10 flex items-center justify-between">
                  <span className="flex w-fit items-center justify-center rounded-xs border border-border bg-white/70 p-3 transition-colors duration-300 group-hover:border-warm/40">
                    <Icon aria-hidden="true" className="size-5 stroke-[1.5] text-foreground" />
                  </span>
                  <span className="display text-4xl leading-none text-brand tabular-nums">0{i + 1}</span>
                </div>
                <div className="relative z-10 flex flex-col gap-2">
                  <p className="text-xl font-semibold tracking-[-0.015em]">{title}</p>
                  <p className="leading-relaxed text-muted-foreground">{text}</p>
                </div>
              </SpotlightCard>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="Why a clip" title="A good call is the best proof. A sound file is a poor way to show it.">
        <div className="mx-auto max-w-[980px] overflow-hidden rounded-[28px] border bg-card shadow-soft">
          {/* On a phone three columns leave a word a line, so each point becomes its own small block there. */}
          <div className="sm:hidden" data-testid="compare-small">
            <p className="flex items-center gap-x-5 border-b px-5 py-3.5 text-sm font-semibold">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <X className="size-4 text-muted-foreground/60" aria-hidden="true" />
                The recording
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="size-4 text-brand-ink" aria-hidden="true" />
                The clip
              </span>
            </p>
            <ul>
              {COMPARE.map(([what, before, after]) => (
                <li key={what} className="border-b px-5 py-4 last:border-0">
                  <p className="text-[15px] font-semibold">{what}</p>
                  <p className="mt-2 flex gap-2 text-[15px] text-muted-foreground">
                    <X className="mt-[3px] size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                    <span>
                      <span className="sr-only">The recording: </span>
                      {before}
                    </span>
                  </p>
                  <p className="mt-1.5 flex gap-2 text-[15px]">
                    <Check className="mt-[3px] size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                    <span>
                      <span className="sr-only">The clip: </span>
                      {after}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <table className="hidden w-full text-left sm:table">
            <thead>
              <tr className="border-b">
                <th scope="col" className="w-[26%] px-4 py-5 sm:px-7">
                  <span className="sr-only">What matters</span>
                </th>
                <th scope="col" className="w-[30%] px-4 py-5 text-lg font-semibold tracking-[-0.01em] text-muted-foreground sm:px-7">
                  The recording
                </th>
                <th scope="col" className="bg-brand-soft px-4 py-5 text-lg font-semibold tracking-[-0.01em] sm:px-7">
                  <span className="flex items-center gap-2.5">
                    <Mark className="size-6" />
                    The clip
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map(([what, before, after]) => (
                <tr key={what} className="border-b align-top last:border-0">
                  <th scope="row" className="px-4 py-5 text-[15px] font-semibold sm:px-7">
                    {what}
                  </th>
                  <td className="px-4 py-5 text-muted-foreground sm:px-7">
                    <span className="flex gap-2.5">
                      <X className="mt-1 hidden size-4 shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
                      {before}
                    </span>
                  </td>
                  <td className="bg-brand-soft px-4 py-5 sm:px-7">
                    <span className="flex gap-2.5">
                      <Check className="mt-1 hidden size-4 shrink-0 text-brand-ink sm:block" aria-hidden="true" />
                      {after}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="bleeped" eyebrow="What gets bleeped" title="Private details are found before you see the words.">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14">
          <figure className="min-w-0">
            <div className="min-h-[330px] rounded-[28px] border bg-card px-5 py-4 shadow-soft sm:px-7 sm:py-6" data-testid="about-words">
              {sample?.lines.map((line, i) => (
                <p key={i} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 py-2 text-[17px] leading-relaxed sm:grid-cols-[4.25rem_minmax(0,1fr)]">
                  <span className={cn('text-sm leading-[1.95]', line.speaker === 'agent' ? 'font-semibold text-brand-ink' : 'text-muted-foreground')}>{line.speaker === 'agent' ? sample.agentName : 'Caller'}</span>
                  <span>
                    {line.words.map((word, at) =>
                      word.bleep ? (
                        <span key={at}>
                          <span aria-hidden="true" className="mx-px rounded-[5px] bg-foreground px-[2px] text-transparent select-none">
                            {word.text}
                          </span>
                          <span className="sr-only">(hidden)</span>{' '}
                        </span>
                      ) : (
                        <span key={at}>{word.text} </span>
                      ),
                    )}
                  </span>
                </p>
              ))}
            </div>
            <figcaption className="mt-3.5 px-1 text-sm text-muted-foreground">From the sample call, as the page found it. Nobody marked these by hand.</figcaption>
          </figure>

          <div className="min-w-0">
            <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
              {HIDDEN.map(([what, how]) => (
                <li key={what} className="grid gap-x-4 gap-y-0.5 py-3.5 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
                  <span className="font-semibold">{what}</span>
                  <span className="text-muted-foreground">{how}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-muted-foreground">
              <span className="font-semibold text-foreground">Left alone:</span> prices, times, percentages, the agent&rsquo;s own name and your business name.
            </p>
            <p className="mt-2 text-muted-foreground">
              <span className="font-semibold text-foreground">Be careful:</span> it works on English and it can miss things. Read the words before you share a clip.
            </p>
          </div>
        </div>
      </Section>

      <InView variants={RISE} transition={EASE} viewOptions={{ margin: '0px 0px -120px 0px' }} once>
        <section id="privacy" className="scroll-mt-24 rounded-[28px] bg-[#f3eee6] px-4 py-9 sm:rounded-[44px] sm:px-12 sm:py-16 lg:px-16 lg:py-20">
          <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
                <LockKeyhole className="size-4" aria-hidden="true" />
                Privacy
              </p>
              <h2 className="display mt-4 max-w-[15ch] text-[clamp(2.1rem,4.2vw,3.25rem)] leading-[1.05] text-balance">The recording stays on your computer.</h2>
              <p className="mt-5 max-w-[42ch] text-lg leading-relaxed text-muted-foreground">There is no server behind this page to send it to. The listening and the video are both made in this tab.</p>
              <p className="mt-5 max-w-[44ch] text-sm text-muted-foreground">You do not have to take this on trust: open the browser&rsquo;s network panel while you make a clip and watch what is asked for.</p>
            </div>
            <dl className="grid content-start gap-3 sm:grid-cols-2">
              <Fact icon={AppWindow} term="Stays in this tab">The recording, the words and the finished video. Nothing is uploaded.</Fact>
              <Fact icon={Download} term="Downloaded once">
                The speech model ({smallest} to {largest} MB, from Hugging Face) and the code that runs it (from jsDelivr). The browser keeps both for the next time.
              </Fact>
              <Fact icon={HardDrive} term="Saved in this browser">Your business name, colour, logo and the look you chose, so the next clip starts where you left off. &ldquo;Start over&rdquo; clears them.</Fact>
              <Fact icon={CloudOff} term="Not here at all">Accounts, cookies and tracking.</Fact>
            </dl>
          </div>
        </section>
      </InView>

      <Section id="questions" eyebrow="Questions" title="Good to know before you drop a call in." side>
        <Accordion type="single" collapsible className="border-t border-foreground/10">
          {QUESTIONS.map(([q, a]) => (
            <AccordionItem key={q} value={q} className="border-foreground/10">
              <AccordionTrigger className="py-5 text-lg font-semibold tracking-[-0.01em] hover:text-brand-ink">{q}</AccordionTrigger>
              <AccordionContent className="max-w-[62ch] pb-6 text-base leading-relaxed text-muted-foreground">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      <InView variants={RISE} transition={EASE} viewOptions={{ margin: '0px 0px -80px 0px' }} once>
        <section className="flex flex-col items-center pt-6 pb-24 text-center sm:pb-32">
          <Mark className="size-24 drop-shadow-[0_18px_30px_rgb(60_30_12/0.35)]" />
          <h2 className="display mt-9 text-[clamp(2.5rem,5.8vw,4.5rem)] leading-[1.02] text-balance">
            You already have <span className="text-brand">the call.</span>
          </h2>
          <p className="mt-5 max-w-[40ch] text-lg text-muted-foreground">See what it looks like as a clip. The sample takes a few seconds.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-2.5">
            <Button variant="brand" size="xl" onClick={top}>
              <Upload aria-hidden="true" />
              Drop a recording
            </Button>
            <Button variant="soft" size="xl" onClick={() => onOpen('sample')}>
              <Play className="fill-current" aria-hidden="true" />
              Try the sample call
            </Button>
          </div>
        </section>
      </InView>

      <footer className="flex flex-col gap-x-8 gap-y-3 border-t border-foreground/10 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center">
        <p className="flex items-center gap-2.5 text-base font-semibold tracking-[-0.02em] text-foreground">
          <Mark className="size-6" />
          {PRODUCT}
        </p>
        <p className="flex-1">
          Made by{' '}
          <a className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground" href="https://ahadali.netlify.app" target="_blank" rel="noreferrer">
            Ahad Ali
          </a>
          . The faces are drawn by{' '}
          <a className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground" href="https://chirpling.vercel.app" target="_blank" rel="noreferrer">
            Chirpling
          </a>
          .
        </p>
        <p>The sample call is made up.</p>
      </footer>
    </div>
  );
}

/** How a section comes in when it is scrolled to: up a little, out of a blur, once. */
const RISE = { hidden: { opacity: 0, y: 24, filter: 'blur(6px)' }, visible: { opacity: 1, y: 0, filter: 'blur(0px)' } };
const EASE = { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const };

/**
 * A part of the page: a small orange label, a big line, then the thing itself.
 * `side` puts the heading on the left and the content beside it; otherwise the heading is centred above.
 */
function Section({ id, eyebrow, title, side, children }: { id?: string; eyebrow: string; title: string; side?: boolean; children: ReactNode }) {
  return (
    <InView variants={RISE} transition={EASE} viewOptions={{ margin: '0px 0px -120px 0px' }} once>
      <section id={id} className={cn('scroll-mt-24 py-14 sm:py-28', side && 'grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,1fr)]')}>
        <div className={cn(!side && 'mx-auto mb-9 max-w-[820px] text-center sm:mb-16')}>
          <p className="text-sm font-semibold text-brand-ink">{eyebrow}</p>
          <h2 className={cn('display mt-4 text-balance', side ? 'text-[clamp(1.9rem,3.1vw,2.5rem)] leading-[1.08]' : 'text-[clamp(1.9rem,4.4vw,3.4rem)] leading-[1.05]')}>{title}</h2>
        </div>
        <div className="min-w-0">{children}</div>
      </section>
    </InView>
  );
}

/** One privacy fact: a framed card whose edge lights up near the pointer. */
function Fact({ icon: Icon, term, children }: { icon: LucideIcon; term: string; children: ReactNode }) {
  return (
    <div className="relative rounded-[26px] border border-foreground/10 bg-white/40 p-2">
      <EdgeLight reach={220} near={64} />
      <div className="relative flex h-full flex-col gap-4 rounded-[18px] bg-white p-5 shadow-soft">
        <span className="w-fit rounded-lg border border-border p-2 text-brand-ink">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div>
          <dt className="text-[17px] font-semibold tracking-[-0.01em]">{term}</dt>
          <dd className="mt-1.5 leading-relaxed text-muted-foreground">{children}</dd>
        </div>
      </div>
    </div>
  );
}
