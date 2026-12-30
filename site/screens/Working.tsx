import { Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

export interface Busy {
  title: string;
  note: string;
  /** 0 to 1, or null when it cannot be measured. */
  progress: number | null;
  /** Everything that will happen, in order, and which one is happening now. */
  steps: string[];
  step: number;
}

/** What the page is doing while a recording is opened and listened to. */
export function Working({ busy, onStop }: { busy: Busy; onStop: (() => void) | null }) {
  const percent = busy.progress === null ? null : Math.round(busy.progress * 100);
  return (
    <main className="mx-auto w-full max-w-[520px] px-5 py-16 sm:py-24" data-testid="busy">
      <h1 className="text-2xl font-semibold tracking-tight">{busy.title}</h1>
      <p className="mt-1.5 text-muted-foreground">{busy.note}</p>

      <div className="mt-7 flex items-center gap-3">
        {percent === null ? (
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-primary/15">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-brand" />
          </div>
        ) : (
          <Progress value={percent} className="flex-1 bg-primary/15 [&>[data-slot=progress-indicator]]:bg-brand" aria-label={busy.title} />
        )}
        <span className="w-10 text-right text-sm text-muted-foreground tabular-nums">{percent === null ? '' : `${percent}%`}</span>
      </div>

      {busy.steps.length > 1 && (
        <ol className="mt-8 grid gap-3 border-t pt-6">
          {busy.steps.map((name, i) => (
            <li key={name} className={cn('flex items-center gap-3 text-sm', i > busy.step && 'text-muted-foreground')}>
              <span className={cn('grid size-5 shrink-0 place-items-center rounded-full border', i < busy.step && 'border-foreground bg-foreground text-background', i === busy.step && 'border-brand text-brand-ink')}>
                {i < busy.step ? <Check className="size-3" aria-hidden="true" /> : i === busy.step ? <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> : null}
              </span>
              <span className={cn(i === busy.step && 'font-medium')}>{name}</span>
            </li>
          ))}
        </ol>
      )}

      {onStop && (
        <Button variant="outline" size="sm" className="mt-8" data-testid="stop" onClick={onStop}>
          Stop
        </Button>
      )}
    </main>
  );
}
