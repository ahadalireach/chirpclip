// The card of "Feature Grid Spotlight Cards", Feature 8 from Hirael <https://hirael.com/blocks/features/feature-08>
// MIT · Mohammad Shehadeh · https://github.com/MohammadShehadeh/hirael
// Taken from 21st.dev. Kept: the hairline rails, the corner marks, the glow at the top and the light that
// follows the pointer. Changed: the colours are this site's own (--warm is the brand orange).

import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Corner crosshair, drawn half outside the card edge like a survey mark. */
export function CrossDecor({ position }: { position: 'top-start' | 'bottom-end' }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      className={cn(
        'pointer-events-none absolute z-10 size-3.5 shrink-0 text-muted-foreground',
        position === 'top-start' && 'top-0 left-0 -translate-x-1/2 -translate-y-1/2',
        position === 'bottom-end' && 'right-0 bottom-0 translate-x-1/2 translate-y-1/2',
      )}
    >
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

export function SpotlightCard({ className, children, ...props }: ComponentProps<'div'>) {
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      data-slot="spotlight-card"
      className={cn(
        'group relative flex h-full flex-col justify-start gap-6 bg-background px-6 pt-8 pb-7 shadow-xs',
        'bg-[radial-gradient(50%_80%_at_25%_0%,var(--warm-glow),transparent)]',
        className,
      )}
      {...props}
    >
      {/* Pointer-follow spotlight, fades in on hover along --mx/--my. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_220px_at_var(--mx)_var(--my),color-mix(in_oklch,var(--warm)_16%,transparent),transparent_70%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />

      <div className="absolute -inset-y-4 -left-px w-px bg-border" />
      <div className="absolute -inset-y-4 -right-px w-px bg-border" />
      <div className="absolute -inset-x-4 -top-px h-px bg-border" />
      <div className="absolute -inset-x-4 -bottom-px h-px bg-border" />

      <CrossDecor position="top-start" />
      <CrossDecor position="bottom-end" />
      {children}
    </div>
  );
}
