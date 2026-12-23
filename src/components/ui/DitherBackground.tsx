import type { CSSProperties, ReactNode } from 'react';

/** 4×4 Bayer ordered-dither matrix. Every dithered surface in Renew is
 * built from these thresholds — no raster textures, no heavy images. */
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** Returns a data-URI SVG tile containing `level` of 16 pixels switched on. */
export function ditherUrl(level: number, color = '#ffffff'): string {
  const threshold = Math.max(1, Math.min(16, Math.round(level)));
  let rects = '';
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      if (BAYER_4[y][x] < threshold) rects += `<rect x='${x}' y='${y}' width='1' height='1'/>`;
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='4' height='4' viewBox='0 0 4 4' shape-rendering='crispEdges'><g fill='${color}'>${rects}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

type Lobe = {
  level: number;
  color: string;
  opacity: number;
  style: CSSProperties;
  mask: string;
  size?: number;
};

const LOBES: Lobe[] = [
  {
    level: 8,
    color: '#ffffff',
    opacity: 0.42,
    size: 7,
    style: { top: '-26vh', left: '-12vw', width: '78vw', height: '86vh' },
    mask: 'radial-gradient(closest-side, #000 0%, rgba(0,0,0,.72) 42%, transparent 100%)',
  },
  {
    level: 6,
    color: '#f3efe6',
    opacity: 0.38,
    size: 8,
    style: { top: '4vh', right: '-22vw', width: '64vw', height: '92vh' },
    mask: 'radial-gradient(closest-side, #000 0%, rgba(0,0,0,.6) 38%, transparent 100%)',
  },
  {
    level: 5,
    color: '#ffffff',
    opacity: 0.3,
    size: 6,
    style: { bottom: '-18vh', left: '18vw', width: '52vw', height: '60vh' },
    mask: 'radial-gradient(closest-side, #000 0%, rgba(0,0,0,.55) 40%, transparent 100%)',
  },
  {
    level: 3,
    color: '#eae6dc',
    opacity: 0.36,
    size: 5,
    style: { left: 0, right: 0, bottom: 0, height: '34vh' },
    mask: 'linear-gradient(to top, #000 0%, rgba(0,0,0,.55) 35%, transparent 100%)',
  },
];

/** Fixed, GPU-cheap 1-bit dither backdrop: layered Bayer tiles revealed by
 * radial masks plus a faint radial key-light. Pure CSS, zero animation. */
export function DitherBackground() {
  return (
    <div className="dither-bg" aria-hidden="true">
      <div className="dither-keylight" />
      <div
        className="dither-grain"
        style={{ backgroundImage: ditherUrl(2, '#ffffff') }}
      />
      {LOBES.map((lobe, index) => (
        <div
          key={index}
          className="dither-lobe"
          style={{
            ...lobe.style,
            opacity: lobe.opacity,
            backgroundImage: ditherUrl(lobe.level, lobe.color),
            backgroundSize: `${lobe.size || 6}px ${lobe.size || 6}px`,
            maskImage: lobe.mask,
            WebkitMaskImage: lobe.mask,
          }}
        />
      ))}
      <div className="dither-vignette" />
    </div>
  );
}

/** Small inline dithered strip (for card headers, banners, empty states). */
export function DitherStrip({ level = 6, height = 8, className = '', fade = 'right' }: { level?: number; height?: number; className?: string; fade?: 'right' | 'left' | 'both' | 'none' }) {
  const mask = fade === 'none' ? undefined : fade === 'both' ? 'linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent)' : fade === 'left' ? 'linear-gradient(270deg, #000, transparent)' : 'linear-gradient(90deg, #000, transparent)';
  return (
    <span
      className={`dither-strip ${className}`.trim()}
      aria-hidden="true"
      style={{
        height,
        backgroundImage: ditherUrl(level, 'currentColor'),
        backgroundSize: '4px 4px',
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    />
  );
}

/** Dithered tile that can sit behind an icon or avatar. */
export function DitherTile({ level = 4, className = '', children }: { level?: number; className?: string; children?: ReactNode }) {
  return (
    <span
      className={`dither-tile ${className}`.trim()}
      style={{ backgroundImage: ditherUrl(level, '#ffffff'), backgroundSize: '4px 4px' }}
    >
      {children}
    </span>
  );
}
