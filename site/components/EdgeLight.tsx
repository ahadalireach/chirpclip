import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * A soft light on the edge of a card that follows the pointer.
 * Put it as the first child of a card that is `relative` and has rounded corners: it takes the card's shape,
 * paints only the rim (the middle is cut out with a mask) and fades away when the pointer is far.
 * Nothing moves on a touch screen, or when the visitor asked for less motion.
 */
export function EdgeLight({ reach = 260, rim = 2, near = 90, className }: { reach?: number; rim?: number; near?: number; className?: string }) {
  const light = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = light.current;
    const card = el?.parentElement;
    if (!el || !card) return;
    if (matchMedia('(hover: none)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const follow = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = card.getBoundingClientRect();
        const x = event.clientX - box.left;
        const y = event.clientY - box.top;
        const close = x > -near && y > -near && x < box.width + near && y < box.height + near;
        el.style.setProperty('--edge-x', `${x}px`);
        el.style.setProperty('--edge-y', `${y}px`);
        el.style.opacity = close ? '1' : '0';
      });
    };
    window.addEventListener('pointermove', follow, { passive: true });
    return () => {
      window.removeEventListener('pointermove', follow);
      cancelAnimationFrame(frame);
    };
  }, [near]);

  const rimOnly = 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)';
  return (
    <div
      ref={light}
      aria-hidden="true"
      className={cn('pointer-events-none absolute -inset-px rounded-[inherit] opacity-0 transition-opacity duration-500', className)}
      style={{
        padding: rim,
        background: `radial-gradient(${reach}px circle at var(--edge-x, 50%) var(--edge-y, 0px), var(--brand) 0%, color-mix(in oklch, var(--brand) 45%, #ffd9b8) 35%, transparent 70%)`,
        mask: rimOnly,
        WebkitMask: rimOnly,
      }}
    />
  );
}
