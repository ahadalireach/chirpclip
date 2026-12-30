import { useId } from 'react';

/**
 * The product's mark: the letter C drawn as a ring of sound, with a play button in its mouth. A call becomes a clip.
 * It sits on an orange tile with the smooth corners of an app icon. Drawn in a 64 unit square; it stays readable
 * down to 16 pixels. The same drawing is site/public/favicon.svg; both are written by .out/logo/final.mjs.
 */
const TILE = 'M64.00 32.00L63.97 42.75L63.89 46.17L63.75 48.64L63.56 50.64L63.31 52.32L63.00 53.79L62.64 55.09L62.21 56.25L61.72 57.30L61.17 58.24L60.55 59.09L59.86 59.86L59.09 60.55L58.24 61.17L57.30 61.72L56.25 62.21L55.09 62.64L53.79 63.00L52.32 63.31L50.64 63.56L48.64 63.75L46.17 63.89L42.75 63.97L32.00 64.00L21.25 63.97L17.83 63.89L15.36 63.75L13.36 63.56L11.68 63.31L10.21 63.00L8.91 62.64L7.75 62.21L6.70 61.72L5.76 61.17L4.91 60.55L4.14 59.86L3.45 59.09L2.83 58.24L2.28 57.30L1.79 56.25L1.36 55.09L1.00 53.79L0.69 52.32L0.44 50.64L0.25 48.64L0.11 46.17L0.03 42.75L0.00 32.00L0.03 21.25L0.11 17.83L0.25 15.36L0.44 13.36L0.69 11.68L1.00 10.21L1.36 8.91L1.79 7.75L2.28 6.70L2.83 5.76L3.45 4.91L4.14 4.14L4.91 3.45L5.76 2.83L6.70 2.28L7.75 1.79L8.91 1.36L10.21 1.00L11.68 0.69L13.36 0.44L15.36 0.25L17.83 0.11L21.25 0.03L32.00 0.00L42.75 0.03L46.17 0.11L48.64 0.25L50.64 0.44L52.32 0.69L53.79 1.00L55.09 1.36L56.25 1.79L57.30 2.28L58.24 2.83L59.09 3.45L59.86 4.14L60.55 4.91L61.17 5.76L61.72 6.70L62.21 7.75L62.64 8.91L63.00 10.21L63.31 11.68L63.56 13.36L63.75 15.36L63.89 17.83L63.97 21.25Z';
const RIM = 'M63.40 32.00L63.37 42.55L63.29 45.91L63.16 48.33L62.97 50.29L62.72 51.94L62.42 53.38L62.06 54.66L61.64 55.80L61.17 56.82L60.62 57.75L60.01 58.58L59.34 59.34L58.58 60.01L57.75 60.62L56.82 61.17L55.80 61.64L54.66 62.06L53.38 62.42L51.94 62.72L50.29 62.97L48.33 63.16L45.91 63.29L42.55 63.37L32.00 63.40L21.45 63.37L18.09 63.29L15.67 63.16L13.71 62.97L12.06 62.72L10.62 62.42L9.34 62.06L8.20 61.64L7.18 61.17L6.25 60.62L5.42 60.01L4.66 59.34L3.99 58.58L3.38 57.75L2.83 56.82L2.36 55.80L1.94 54.66L1.58 53.38L1.28 51.94L1.03 50.29L0.84 48.33L0.71 45.91L0.63 42.55L0.60 32.00L0.63 21.45L0.71 18.09L0.84 15.67L1.03 13.71L1.28 12.06L1.58 10.62L1.94 9.34L2.36 8.20L2.83 7.18L3.38 6.25L3.99 5.42L4.66 4.66L5.42 3.99L6.25 3.38L7.18 2.83L8.20 2.36L9.34 1.94L10.62 1.58L12.06 1.28L13.71 1.03L15.67 0.84L18.09 0.71L21.45 0.63L32.00 0.60L42.55 0.63L45.91 0.71L48.33 0.84L50.29 1.03L51.94 1.28L53.38 1.58L54.66 1.94L55.80 2.36L56.82 2.83L57.75 3.38L58.58 3.99L59.34 4.66L60.01 5.42L60.62 6.25L61.17 7.18L61.64 8.20L62.06 9.34L62.42 10.62L62.72 12.06L62.97 13.71L63.16 15.67L63.29 18.09L63.37 21.45Z';

export function Mark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff9450" />
          <stop offset=".5" stopColor="#f06a2b" />
          <stop offset="1" stopColor="#dd5119" />
        </linearGradient>
        <radialGradient id={`${id}shine`} cx=".28" cy="-.05" r="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".38" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}edge`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset=".4" stopColor="#fff" stopOpacity="0" />
          <stop offset=".75" stopColor="#7a2400" stopOpacity="0" />
          <stop offset="1" stopColor="#7a2400" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id={`${id}ink`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#ffeadb" />
        </linearGradient>
        <filter id={`${id}sh`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="1.1" floodColor="#8a2c00" floodOpacity=".32" />
        </filter>
      </defs>
      <path d={TILE} fill={`url(#${id}bg)`} />
      <path d={TILE} fill={`url(#${id}shine)`} />
      <path d={RIM} fill="none" stroke={`url(#${id}edge)`} strokeWidth="1.2" />
      <g filter={`url(#${id}sh)`}>
        <path d="M42.96 45.52A16.5 16.5 0 1 1 42.96 18.48" fill="none" stroke={`url(#${id}ink)`} strokeWidth="7.4" strokeLinecap="round" />
        <path d="M33.14 25.80L44.05 32L33.14 38.20Z" fill={`url(#${id}ink)`} stroke={`url(#${id}ink)`} strokeWidth="2.8" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
