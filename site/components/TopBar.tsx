import { LockKeyhole } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { PRODUCT } from '../../src/product';
import { Mark } from '@/components/Mark';
import { cn } from '@/lib/utils';

const LINKS = [
  ['How it works', '#how'],
  ['What gets bleeped', '#bleeped'],
  ['Privacy', '#privacy'],
  ['Questions', '#questions'],
];

/**
 * The bar at the top. On the first page it starts clear and becomes a pane of glass once the page moves;
 * in the editor it is the glass from the start and names the recording. The logo is the way back to the first page.
 */
export function TopBar({ recording, action, onHome }: { recording: ReactNode | null; action: ReactNode; onHome: () => void }) {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const check = () => setMoved(window.scrollY > 12);
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);
  const glass = moved || recording !== null;

  return (
    <header className={cn('sticky top-0 z-30 pt-3', recording !== null ? 'px-5' : 'px-3')}>
      <div
        className={cn(
          'mx-auto flex h-14 w-full items-center gap-3 rounded-full border py-2 pr-2.5 pl-4 transition-[background-color,border-color,box-shadow] duration-300',
          // In the editor the bar is exactly as wide as the two columns under it.
          recording !== null ? 'max-w-[1280px]' : 'max-w-[1240px]',
          glass ? 'border-border/70 bg-white/75 shadow-soft backdrop-blur-xl backdrop-saturate-150' : 'border-transparent',
        )}
      >
        <a
          className="flex shrink-0 items-center gap-2.5 rounded-full pr-2 text-[18px] font-semibold tracking-[-0.02em] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          href="/"
          data-testid="home"
          title={recording !== null ? 'Back to the first page. Your clip is kept.' : undefined}
          onClick={(event) => {
            event.preventDefault();
            onHome();
          }}
        >
          <Mark className="size-8 drop-shadow-[0_2px_4px_rgb(40_20_10/0.25)]" />
          {PRODUCT}
        </a>

        {recording !== null ? (
          <div className="flex min-w-0 flex-1">
            <p className="hidden min-w-0 truncate rounded-full bg-foreground/[0.05] px-3.5 py-1.5 text-sm text-muted-foreground sm:block">{recording}</p>
          </div>
        ) : (
          <nav className="hidden flex-1 justify-center gap-1 md:flex" aria-label="On this page">
            {LINKS.map(([name, to]) => (
              <a key={to} href={to} className="rounded-full px-3.5 py-2 text-[15px] font-medium text-foreground/80 transition-colors outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                {name}
              </a>
            ))}
          </nav>
        )}
        {recording === null && <span className="flex-1 md:hidden" />}

        {recording !== null && (
          <p className="hidden items-center gap-1.5 pr-1 text-sm text-muted-foreground md:flex" title="Everything runs in your browser. The recording never leaves this computer.">
            <LockKeyhole className="size-3.5 text-brand-ink" aria-hidden="true" />
            Stays on this computer
          </p>
        )}
        {action}
      </div>
    </header>
  );
}
