import { ArrowLeftRight, TriangleAlert, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { editLine, flipLine, hiddenCount, linesOf, rangeOver, swapSides, toggleWord, type Project, type Settings } from '../../src/app/project';
import { clock } from '../../src/render';
import { textOf } from '../../src/transcript/lines';
import type { BleepReason, Speaker } from '../../src/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const REASONS: Record<BleepReason, string> = { number: 'a number', email: 'an email address', name: 'a name', spelled: 'spelled out', address: 'an address', date: 'a date of birth', manual: 'your choice' };

const tool = 'rounded-sm px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring';

/** Everything that was said, line by line: hide or show a word, fix a line, pick the part to use. */
export function Words({
  project,
  settings,
  onProject,
  onRange,
  onUndo,
}: {
  project: Project;
  settings: Settings;
  onProject: (project: Project) => void;
  onRange: (range: Settings['range']) => void;
  /** Null when there is nothing to take back. */
  onUndo: (() => void) | null;
}) {
  const lines = useMemo(() => linesOf(project), [project]);
  const [editing, setEditing] = useState(-1);
  // The first and last caption line of the chosen part.
  const [part, setPart] = useState<[number, number] | null>(null);
  const choose = (first: number, last: number) => {
    const a = Math.min(first, last);
    const b = Math.max(first, last);
    setPart([a, b]);
    onRange(rangeOver(project, lines[a].line, lines[b].line));
  };
  const count = hiddenCount(project);
  const range = settings.range;
  const names: Record<Speaker, string> = { agent: settings.brand.agentName || 'Agent', caller: settings.brand.callerName || 'Caller' };

  return (
    <section className="@container overflow-hidden rounded-xl border bg-card" aria-label="Words">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b px-4 py-3">
        <p className="min-w-[16rem] flex-1 text-sm text-muted-foreground" data-testid="hidden-count">
          <span className="font-medium text-foreground">
            {count.hidden} {count.hidden === 1 ? 'word is' : 'words are'} hidden ({count.found} found for you).
          </span>{' '}
          Click any word to hide or show it. Listen once before you share: a rule can miss things.
        </p>
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" data-testid="undo" aria-label="Undo the last change" disabled={!onUndo} onClick={() => onUndo?.()}>
                <Undo2 aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Undo (Ctrl+Z)</TooltipContent>
          </Tooltip>
          <Button variant="ghost" size="sm" data-testid="swap" onClick={() => onProject(swapSides(project))}>
            <ArrowLeftRight aria-hidden="true" />
            Swap agent and caller
          </Button>
        </div>
      </div>

      {!project.sureOfSpeakers && (
        <p className="flex gap-2.5 border-b bg-warn px-4 py-2.5 text-sm text-warn-foreground" data-testid="unsure">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          The two voices sound alike, so who says what is a guess. Click a speaker's name to give that line to the other one.
        </p>
      )}

      <p className="border-b bg-muted/40 px-4 py-2 text-sm text-muted-foreground" data-testid="range">
        {range ? (
          <>
            <span className="font-medium text-foreground">
              Using {clock(range.start)} to {clock(range.end)}.
            </span>{' '}
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => onRange(null)}>
              Use the whole call
            </button>
          </>
        ) : (
          'Using the whole call. To use a part, pick its first line with "From here", then its last with "To here".'
        )}
      </p>

      {/* Every word is a button, so a keyboard would have to pass hundreds of them to get to the video. */}
      <button
        type="button"
        className="sr-only focus-visible:not-sr-only focus-visible:block focus-visible:w-full focus-visible:border-b focus-visible:bg-card focus-visible:px-4 focus-visible:py-2 focus-visible:text-left focus-visible:text-sm focus-visible:font-medium focus-visible:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onClick={() => document.querySelector<HTMLElement>('[data-testid="play"]')?.focus()}
      >
        Skip the words, go to the video
      </button>

      <ScrollArea className="h-[max(320px,calc(100vh-17.5rem))]">
        <ol className="py-1.5">
          {lines.map(({ line, indexes }, at) => {
            const outside = range !== null && (line.end <= range.start || line.start >= range.end);
            const split = project.kind === 'split';
            return (
              <li key={`${line.start}-${at}`} className={cn('line group/line relative grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 px-4 py-1.5 transition-colors hover:bg-muted/40 @xl:grid-cols-[2.75rem_6.5rem_minmax(0,1fr)]', outside && 'outside opacity-40')} data-testid="line" data-speaker={line.speaker}>
                <span className="row-span-2 text-xs leading-6 text-muted-foreground tabular-nums @xl:row-span-1">{clock(line.start)}</span>
                <div className="min-w-0">
                    <button
                      type="button"
                      data-testid="speaker"
                      className={cn('block max-w-full truncate text-left text-sm leading-6 font-semibold', line.speaker === 'agent' ? 'text-brand-ink' : 'text-foreground', !split && 'underline-offset-2 hover:underline', split && 'cursor-default')}
                      disabled={split}
                      title={split ? 'This speaker has its own channel' : 'Give this line to the other speaker'}
                      onClick={() => onProject(flipLine(project, indexes))}
                    >
                      {names[line.speaker]}
                    </button>
                </div>
                <div className="col-start-2 min-w-0 @xl:col-start-3">
                    <span className="absolute top-1 right-3 z-10 flex gap-0.5 rounded-md border bg-card p-0.5 opacity-0 shadow-xs transition-opacity group-focus-within/line:opacity-100 group-hover/line:opacity-100 [@media(hover:none)]:opacity-100">
                      <button type="button" className={tool} onClick={() => setEditing(editing === at ? -1 : at)}>
                        {editing === at ? 'Done' : 'Fix text'}
                      </button>
                      <button type="button" className={tool} onClick={() => choose(at, range && part ? Math.max(at, Math.min(part[1], lines.length - 1)) : lines.length - 1)}>
                        From here
                      </button>
                      <button type="button" className={tool} onClick={() => choose(range && part ? Math.min(at, part[0]) : 0, at)}>
                        To here
                      </button>
                    </span>
                  {editing === at ? (
                    <Input
                      className="my-0.5 bg-background"
                      defaultValue={textOf(line)}
                      autoFocus
                      aria-label="Text of this line"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                        if (event.key === 'Escape') setEditing(-1);
                      }}
                      onBlur={(event) => {
                        setEditing(-1);
                        onProject(editLine(project, indexes, event.target.value));
                      }}
                    />
                  ) : (
                    <p className="-mx-[2px] flex flex-wrap gap-y-0.5 text-[15px] leading-6" data-testid="text">
                      {line.words.map((word, i) => (
                        <button
                          type="button"
                          key={indexes[i]}
                          data-hidden={word.bleep ? 'true' : undefined}
                          className="rounded-[4px] px-[2px] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-[hidden]:mx-px data-[hidden]:bg-foreground data-[hidden]:text-transparent dark:data-[hidden]:bg-foreground/75 data-[hidden]:hover:text-background data-[hidden]:focus-visible:text-background"
                          aria-pressed={Boolean(word.bleep)}
                          title={word.bleep ? `Hidden: ${REASONS[word.reason ?? 'manual']}. Click to show.` : 'Click to hide'}
                          onClick={() => onProject(toggleWord(project, indexes[i]))}
                        >
                          {word.text}
                        </button>
                      ))}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </ScrollArea>
    </section>
  );
}
