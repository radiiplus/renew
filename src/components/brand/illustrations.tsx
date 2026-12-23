import type { ReactNode, SVGProps } from 'react';
import type { WalletGlyph } from '../../lib/wallet';

type ArtProps = { className?: string; size?: number } & Omit<SVGProps<SVGSVGElement>, 'children'>;

/* ------------------------------------------------------------------ */
/*  Renew mark — two opposing arcs (r 12.5), endpoint nodes, centre    */
/*  square. The core of the whole identity.                            */
/* ------------------------------------------------------------------ */
export function RenewMark({ size = 32, className, orbit = false, ...rest }: ArtProps & { orbit?: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className ? `renew-mark ${className}` : 'renew-mark'}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <g className={orbit ? 'mark-orbit' : undefined}>
        <path d="M13.17 17.75A12.5 12.5 0 0 1 34.83 17.75" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M34.83 30.25A12.5 12.5 0 0 1 13.17 30.25" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="13.17" cy="17.75" r="1.9" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="34.83" cy="17.75" r="1.9" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="34.83" cy="30.25" r="1.9" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="13.17" cy="30.25" r="1.9" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
      </g>
      <rect x="20.4" y="20.4" width="7.2" height="7.2" rx="1.4" stroke="currentColor" strokeWidth="2" />
      <circle cx="24" cy="24" r="1.2" fill="currentColor" />
    </svg>
  );
}

/* Dither dot field used inside illustrations. */
function dotGrid(x: number, y: number, cols: number, rows: number, gap = 6, skip?: (c: number, r: number) => boolean) {
  const dots: ReactNode[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (skip?.(c, r)) continue;
      dots.push(<circle key={`${x}-${y}-${c}-${r}`} cx={x + c * gap} cy={y + r * gap} r={c % 2 === r % 2 ? 0.85 : 0.5} fill="currentColor" stroke="none" />);
    }
  }
  return dots;
}

const artBase = (className?: string) => `art ${className || ''}`.trim();

/* ------------------------------------------------------------------ */
/*  Hero / recurring payment                                           */
/* ------------------------------------------------------------------ */
export function RecurringPaymentArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.5">{dotGrid(14, 18, 9, 5, 7, (c, r) => c > 4 && r > 2)}</g>
      <g opacity="0.45">{dotGrid(210, 106, 9, 7, 7, (c, r) => (c + r) % 3 === 0)}</g>

      {/* orbit dial */}
      <circle cx="140" cy="90" r="58" stroke="currentColor" strokeWidth="1" strokeDasharray="1 6" opacity="0.5" />
      <g className="art-orbit">
        <path d="M97.6 64.4A48 48 0 1 1 182.4 64.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.35" />
      </g>
      <g className="art-turn">
        <path d="M104 90a36 36 0 0 1 72 0" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M176 90a36 36 0 0 1-72 0" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="104" cy="90" r="3.6" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="176" cy="90" r="3.6" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
      </g>
      <rect x="130.5" y="80.5" width="19" height="19" rx="3" stroke="currentColor" strokeWidth="2" />
      <circle cx="140" cy="90" r="2.6" fill="currentColor" />

      {/* clock ticks around the dial */}
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const r1 = 52;
        const r2 = i % 3 === 0 ? 58 : 55;
        return (
          <line
            key={i}
            x1={140 + Math.cos(a) * r1}
            y1={90 + Math.sin(a) * r1}
            x2={140 + Math.cos(a) * r2}
            y2={90 + Math.sin(a) * r2}
            stroke="currentColor"
            strokeWidth="1.2"
            opacity={i % 3 === 0 ? 0.8 : 0.4}
          />
        );
      })}

      {/* coin on the orbit */}
      <g className="art-coin">
        <circle cx="184" cy="40" r="15" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="184" cy="40" r="10.5" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" opacity="0.6" />
        <text x="184" y="44.5" textAnchor="middle" fontSize="13" fontFamily="var(--font-serif, Georgia, serif)" fill="currentColor">$</text>
      </g>

      {/* calendar chip */}
      <g>
        <rect x="22" y="98" width="66" height="58" rx="12" fill="var(--bg, #050505)" fillOpacity="0.6" stroke="currentColor" strokeWidth="1.4" />
        <path d="M22 116h66" stroke="currentColor" strokeWidth="1.1" opacity="0.6" />
        <path d="M38 94v9M72 94v9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={33 + i * 12} y={128} width={6} height={6} rx={1.4} fill="currentColor" opacity={i === 1 ? 1 : 0.35} />
        ))}
        <rect x="33" y="141" width="24" height="3" rx="1.5" fill="currentColor" opacity="0.35" />
      </g>

      {/* receipt chip */}
      <g>
        <path d="M204 44h46v62l-7-5-8 5-8-5-8 5-8-5-7 5V44Z" fill="var(--bg, #050505)" fillOpacity="0.6" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M214 56h26M214 66h20M214 76h26M214 86h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        <path d="m232 86 3.4 3.6 6.6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      <g fontFamily="var(--font-mono, monospace)" fontSize="7.5" letterSpacing="1.4" fill="currentColor" opacity="0.55">
        <text x="24" y="28">CYCLE 03 / 06</text>
        <text x="202" y="170">USDC · 30D</text>
      </g>
      <path d="M24 40h34M24 45h18" stroke="currentColor" strokeWidth="1" opacity="0.4" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Wallet connection                                                  */
/* ------------------------------------------------------------------ */
export function WalletConnectionArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.45">{dotGrid(20, 128, 12, 5, 7, (c, r) => (c * 3 + r) % 4 === 0)}</g>
      <g opacity="0.4">{dotGrid(186, 22, 11, 4, 7, (c, r) => (c + r) % 3 !== 0)}</g>

      {/* wallet */}
      <g>
        <rect x="26" y="48" width="92" height="70" rx="16" stroke="currentColor" strokeWidth="1.8" fill="var(--bg, #050505)" fillOpacity="0.5" />
        <path d="M26 64c0-9 7-16 16-16h44" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
        <rect x="90" y="72" width="42" height="24" rx="8" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="108" cy="84" r="3" fill="currentColor" />
        <path d="M40 100h26M40 108h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
      </g>

      {/* connector */}
      <g>
        <path d="M124 84h36" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 5" />
        <path d="M166 84h32" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 5" />
        <circle cx="132" cy="84" r="4.5" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="162" cy="84" r="4.5" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <g className="art-pulse">
          <rect x="136" y="47" width="24" height="18" rx="5" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
          <path d="M143 53v6M148 51v10M153 55v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <path d="m137 100 5 5-5 5M146 105h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.6" />
      </g>

      {/* dapp tile with renew arcs */}
      <g>
        <rect x="204" y="46" width="60" height="74" rx="16" stroke="currentColor" strokeWidth="1.8" fill="var(--bg, #050505)" fillOpacity="0.5" />
        <g transform="translate(216 56) scale(0.75)">
          <path d="M13.17 17.75A12.5 12.5 0 0 1 34.83 17.75" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M34.83 30.25A12.5 12.5 0 0 1 13.17 30.25" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="20.4" y="20.4" width="7.2" height="7.2" rx="1.4" stroke="currentColor" strokeWidth="2" />
        </g>
        <path d="M222 104h24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      </g>

      <g fontFamily="var(--font-mono, monospace)" fontSize="7.5" letterSpacing="1.4" fill="currentColor" opacity="0.55">
        <text x="28" y="142">SIGNER</text>
        <text x="206" y="142">RENEW</text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Subscription authorization                                         */
/* ------------------------------------------------------------------ */
export function AuthorizationArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.4">{dotGrid(20, 22, 8, 5, 7, (c, r) => c + r > 5)}</g>
      <g opacity="0.4">{dotGrid(214, 110, 8, 6, 7, (c, r) => c + r < 5)}</g>
      <circle cx="140" cy="90" r="72" stroke="currentColor" strokeWidth="1" strokeDasharray="1 7" opacity="0.45" />
      <g className="art-turn-slow">
        <path d="M78 74a68 68 0 0 1 124 0" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 6" opacity="0.55" />
        <path d="M202 106a68 68 0 0 1-124 0" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 6" opacity="0.55" />
      </g>

      {/* shield */}
      <path d="M140 28 84 50v38c0 32 23 52 56 64 33-12 56-32 56-64V50l-56-22Z" fill="var(--bg, #050505)" fillOpacity="0.6" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M140 40 96 57v31c0 25 17.5 41 44 51.5" stroke="currentColor" strokeWidth="1" opacity="0.35" strokeLinecap="round" />

      {/* cap gauge */}
      <path d="M108 84h64" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity="0.25" />
      <path d="M108 84h42" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <path d="M150 72v24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M172 84h6" stroke="currentColor" strokeWidth="1.4" opacity="0.5" />
      <g className="art-pulse">
        <circle cx="150" cy="84" r="6" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="2" />
      </g>
      <text x="140" y="116" textAnchor="middle" fontFamily="var(--font-mono, monospace)" fontSize="8.5" letterSpacing="2" fill="currentColor" opacity="0.7">CAPPED</text>

      {/* amount tokens */}
      <g>
        <rect x="24" y="118" width="56" height="26" rx="13" stroke="currentColor" strokeWidth="1.3" />
        <text x="52" y="135" textAnchor="middle" fontFamily="var(--font-mono, monospace)" fontSize="9" letterSpacing="1" fill="currentColor">MAX</text>
        <rect x="200" y="36" width="56" height="26" rx="13" stroke="currentColor" strokeWidth="1.3" />
        <text x="228" y="53" textAnchor="middle" fontFamily="var(--font-mono, monospace)" fontSize="9" letterSpacing="1" fill="currentColor">× 06</text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Payment success                                                    */
/* ------------------------------------------------------------------ */
export function PaymentSuccessArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.42">{dotGrid(18, 112, 13, 6, 7, (c, r) => (c + r * 2) % 5 === 0)}</g>
      <g opacity="0.42">{dotGrid(180, 18, 12, 6, 7, (c, r) => (c * 2 + r) % 5 === 0)}</g>
      <g className="art-burst">
        {Array.from({ length: 16 }).map((_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const long = i % 4 === 0;
          return (
            <line
              key={i}
              x1={140 + Math.cos(a) * 62}
              y1={90 + Math.sin(a) * 62}
              x2={140 + Math.cos(a) * (long ? 76 : 68)}
              y2={90 + Math.sin(a) * (long ? 76 : 68)}
              stroke="currentColor"
              strokeWidth={long ? 2 : 1.2}
              strokeLinecap="round"
              opacity={long ? 0.85 : 0.4}
            />
          );
        })}
      </g>
      <circle cx="140" cy="90" r="50" fill="var(--bg, #050505)" fillOpacity="0.55" stroke="currentColor" strokeWidth="2.2" />
      <g className="art-turn">
        <path d="M118 62a36 36 0 0 1 44 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
        <circle cx="96" cy="90" r="3.2" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="184" cy="90" r="3.2" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.5" />
      </g>
      <path d="m118 91 15 15 29-31" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" className="art-draw" />
      <g fontFamily="var(--font-mono, monospace)" fontSize="7.5" letterSpacing="1.4" fill="currentColor" opacity="0.55">
        <text x="22" y="30">SETTLED</text>
        <text x="216" y="164">ON-CHAIN</text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Cancelled subscription                                             */
/* ------------------------------------------------------------------ */
export function CancelledSubscriptionArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.4">{dotGrid(18, 26, 8, 6, 7, (c, r) => c + r < 5)}</g>
      <g opacity="0.4">{dotGrid(204, 104, 9, 7, 7, (c, r) => c + r > 6)}</g>
      <circle cx="140" cy="90" r="64" stroke="currentColor" strokeWidth="1" strokeDasharray="1 7" opacity="0.45" />
      <g className="art-turn-slow">
        {/* arcs with a deliberate gap */}
        <path d="M92 68a54 54 0 0 1 40-30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M188 112a54 54 0 0 1-40 30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="92" cy="68" r="3.6" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="188" cy="112" r="3.6" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
      </g>
      <rect x="122" y="72" width="36" height="36" rx="5" stroke="currentColor" strokeWidth="2" strokeDasharray="4 5" opacity="0.6" />
      <path d="M126 90h28" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <g fontFamily="var(--font-mono, monospace)" fontSize="7.5" letterSpacing="1.4" fill="currentColor" opacity="0.55">
        <text x="22" y="152">MANDATE INACTIVE</text>
        <text x="202" y="30">ARRESTED</text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  On-chain flow                                                      */
/* ------------------------------------------------------------------ */
export function OnChainFlowArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <g opacity="0.4">{dotGrid(20, 134, 12, 4, 7, (c, r) => (c + r) % 3 === 0)}</g>
      <g opacity="0.4">{dotGrid(176, 20, 12, 4, 7, (c, r) => (c + r) % 3 === 1)}</g>
      {/* ledger blocks */}
      <g>
        <rect x="24" y="62" width="62" height="56" rx="12" stroke="currentColor" strokeWidth="1.8" fill="var(--bg, #050505)" fillOpacity="0.5" />
        <path d="M38 78h22M38 88h30M38 98h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        <rect x="66" y="78" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.7" />
      </g>
      <g>
        <rect x="109" y="44" width="62" height="92" rx="12" stroke="currentColor" strokeWidth="1.8" fill="var(--bg, #050505)" fillOpacity="0.55" />
        <g transform="translate(124 62) scale(0.55)">
          <path d="M13.17 17.75A12.5 12.5 0 0 1 34.83 17.75" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M34.83 30.25A12.5 12.5 0 0 1 13.17 30.25" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <rect x="20.4" y="20.4" width="7.2" height="7.2" rx="1.4" stroke="currentColor" strokeWidth="3" />
        </g>
        <path d="M123 108h34M123 118h20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        <g className="art-pulse">
          <circle cx="140" cy="150" r="4" fill="var(--bg, #050505)" stroke="currentColor" strokeWidth="1.6" />
        </g>
      </g>
      <g>
        <rect x="194" y="62" width="62" height="56" rx="12" stroke="currentColor" strokeWidth="1.8" fill="var(--bg, #050505)" fillOpacity="0.5" />
        <path d="M208 78h32M208 88h22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        <path d="m212 100 5 5 10-11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {/* connectors */}
      <path d="M86 90h23M171 90h23" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 5" />
      <path d="m104 85 5 5-5 5M189 85l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
      <g fontFamily="var(--font-mono, monospace)" fontSize="7.5" letterSpacing="1.4" fill="currentColor" opacity="0.55">
        <text x="26" y="46">INTENT</text>
        <text x="196" y="146">RECEIPT</text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty state                                                        */
/* ------------------------------------------------------------------ */
export function EmptyStateArt({ className, ...rest }: ArtProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 130" fill="none" className={artBase(className)} aria-hidden="true" {...rest}>
      <circle cx="100" cy="65" r="42" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1 6" opacity="0.6" />
      <g className="art-float">
        <rect x="80" y="45" width="40" height="40" rx="8" stroke="currentColor" strokeWidth="2" transform="rotate(45 100 65)" fill="var(--bg, #050505)" />
        <circle cx="100" cy="65" r="3.4" fill="currentColor" />
      </g>
      <path d="M38 65h-18M180 65h-18M100 105v12M100 13v12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
      <g opacity="0.55">{dotGrid(24, 24, 5, 4, 7, (c, r) => (c + r) % 2 === 0)}</g>
      <g opacity="0.55">{dotGrid(152, 84, 5, 4, 7, (c, r) => (c + r) % 2 === 0)}</g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Loading / transaction state orbit                                  */
/* ------------------------------------------------------------------ */
export function LoadingOrbit({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 48 48" fill="none" className={`orbit-loader ${className || ''}`.trim()} aria-hidden="true">
      <path d="M13.17 17.75A12.5 12.5 0 0 1 34.83 17.75" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.2" />
      <path d="M34.83 30.25A12.5 12.5 0 0 1 13.17 30.25" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.2" />
      <g className="orbit-spin">
        <path d="M13.17 17.75A12.5 12.5 0 0 1 34.83 17.75" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M34.83 30.25A12.5 12.5 0 0 1 24 36.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </g>
      <rect x="21.2" y="21.2" width="5.6" height="5.6" rx="1.1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Wallet glyphs — monochrome, geometric, never remote icons          */
/* ------------------------------------------------------------------ */
const WALLET_GLYPHS: Record<WalletGlyph, ReactNode> = {
  varial: (
    <>
      <path d="M12 3 4 20h16L12 3Z" />
      <path d="M12 9.5v5.5" />
      <circle cx="12" cy="18" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  xbull: (
    <>
      <path d="M5 4c3.6 2.6 5.6 5.7 7 9.3 1.4-3.6 3.4-6.7 7-9.3" />
      <path d="M5.5 20c2.8-1.5 5-3.8 6.5-6.8 1.5 3 3.7 5.3 6.5 6.8" />
      <path d="M12 13.2V17" />
    </>
  ),
  albedo: (
    <>
      <path d="M4 16a8 8 0 0 1 16 0" />
      <path d="M2 19.5h20M12 3.5v4M5 6.5l2.6 2.6M19 6.5l-2.6 2.6" />
    </>
  ),
  lobstr: (
    <>
      <path d="M5 7.5a7 7 0 0 1 14 0M7 11.5a4 4 0 0 1 10 0" />
      <path d="M9 15.5h6M12 15.5V21M8 18.5l-2 2.5M16 18.5l2 2.5" />
    </>
  ),
  rabet: (
    <>
      <path d="M8.5 4c0 3.4 1.2 5.8 3.5 7.6C14.3 9.8 15.5 7.4 15.5 4" />
      <path d="M6 14.5a6 6 0 0 0 12 0c0-2.2-2.6-3.6-6-3.6s-6 1.4-6 3.6Z" />
      <path d="M10 20.5h4" />
    </>
  ),
  passkey: (
    <path d="M12 11a2 2 0 0 1 2 2c0 2.5-.4 4.7-1.3 6.5M9.5 19.3c.8-1.9 1.2-4 1.2-6.3a1.6 1.6 0 0 1 .3-1M7.2 16.8c.8-1.4 1.3-2.9 1.3-4.8a3.5 3.5 0 0 1 5.6-2.8M16.6 17.5c.5-1.6.8-3.3.8-4.8a5.4 5.4 0 0 0-9.6-3.6M5 13.5c0-1 .1-1.9.4-2.8A7 7 0 0 1 18.7 12c0 1 0 2-.1 3" />
  ),
  generic: (
    <>
      <rect x="3.5" y="6" width="17" height="13" rx="3" />
      <path d="M3.5 10h17M15.5 14h2" />
    </>
  ),
};

export function WalletGlyphIcon({ glyph, size = 22, className }: { glyph: WalletGlyph; size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ? `wallet-glyph ${className}` : 'wallet-glyph'}
    >
      {WALLET_GLYPHS[glyph] || WALLET_GLYPHS.generic}
    </svg>
  );
}
