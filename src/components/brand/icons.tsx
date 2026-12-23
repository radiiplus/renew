import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'overview' | 'plans' | 'subscribers' | 'activity' | 'settings' | 'collections'
  | 'bell' | 'wallet' | 'chevronDown' | 'chevronRight' | 'chevronLeft' | 'arrowUpRight'
  | 'arrowRight' | 'arrowLeft' | 'arrowDown' | 'plus' | 'search' | 'copy' | 'check'
  | 'close' | 'external' | 'trash' | 'edit' | 'archive' | 'bolt' | 'shield' | 'lock'
  | 'passkey' | 'menu' | 'logout' | 'refresh' | 'filter' | 'clock' | 'alert' | 'info'
  | 'link' | 'mail' | 'calendar' | 'repeat' | 'eye' | 'terminal' | 'more' | 'receipt'
  | 'pause' | 'user' | 'download' | 'globe' | 'play' | 'send' | 'layers';

const dot = (cx: number, cy: number, r = 0.9) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

const ICONS: Record<IconName, ReactNode> = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </>
  ),
  plans: (
    <>
      <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
      <path d="M3 12l9 4.5 9-4.5" />
      <path d="M3 16.5 12 21l9-4.5" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
      <path d="M3 12l9 4.5 9-4.5" />
    </>
  ),
  subscribers: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.6 20c.6-3.4 3.2-5.2 6.4-5.2s5.8 1.8 6.4 5.2" />
      <circle cx="17.2" cy="9" r="2.4" />
      <path d="M17 14.6c2.3.2 4 1.6 4.5 4.2" />
    </>
  ),
  activity: <path d="M2 12h4l2.5-7 5 14 2.5-7h6" />,
  settings: (
    <>
      <path d="M3 6h8M16 6h5M3 12h3M11 12h10M3 18h9M17 18h4" />
      <circle cx="13.5" cy="6" r="2.3" />
      <circle cx="8.5" cy="12" r="2.3" />
      <circle cx="14.5" cy="18" r="2.3" />
    </>
  ),
  collections: (
    <>
      <path d="M4 6h9M4 12h7M4 18h5" />
      <circle cx="17" cy="12" r="5" />
      <path d="m17.4 9.4-1.6 2.8h2.5l-1.4 2.6" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
      <path d="M10 19a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  wallet: (
    <>
      <path d="M19 8V6.8A1.8 1.8 0 0 0 17.2 5H5.8A2.3 2.3 0 0 0 3.5 7.3v9.4A2.3 2.3 0 0 0 5.8 19h11.4a1.8 1.8 0 0 0 1.8-1.8V16" />
      <path d="M21 9.5h-4.5a2.5 2.5 0 0 0 0 5H21v-5Z" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  arrowUpRight: <path d="M7 17 17 7M8 7h9v9" />,
  arrowRight: <path d="M4 12h16m-6-6 6 6-6 6" />,
  arrowLeft: <path d="M20 12H4m6-6-6 6 6 6" />,
  arrowDown: <path d="M12 4v16m-6-6 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  external: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4.8A.8.8 0 0 1 9.8 4h4.4a.8.8 0 0 1 .8.8V7" />
      <path d="M6.5 7l.8 11.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8L17.5 7M10 11v5M14 11v5" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="m13.5 7.5 3 3" />
    </>
  ),
  archive: (
    <>
      <rect x="3.5" y="4" width="17" height="4.5" rx="1" />
      <path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5M10 12.5h4" />
    </>
  ),
  bolt: <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8Z" />,
  shield: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 7.8 7.5 9.5 4.3-1.7 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m8.8 12 2.3 2.3 4.2-4.4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9.5" rx="2.2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      {dot(12, 15.6, 1.1)}
    </>
  ),
  passkey: (
    <path d="M12 11a2 2 0 0 1 2 2c0 2.5-.4 4.7-1.3 6.5M9.5 19.3c.8-1.9 1.2-4 1.2-6.3a1.6 1.6 0 0 1 .3-1M7.2 16.8c.8-1.4 1.3-2.9 1.3-4.8a3.5 3.5 0 0 1 5.6-2.8M16.6 17.5c.5-1.6.8-3.3.8-4.8a5.4 5.4 0 0 0-9.6-3.6M5 13.5c0-1 .1-1.9.4-2.8A7 7 0 0 1 18.7 12c0 1 0 2-.1 3" />
  ),
  menu: <path d="M4 7h16M4 12h16M4 18h16" />,
  logout: <path d="M10 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20H10M14 8l4 4-4 4M18 12H9" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3l1.7-1.8M20 20v-4.5h-4.5" />,
  filter: <path d="M4 6h16l-6.2 7.2V19l-3.6-1.8v-4L4 6Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4 2.8 19.5h18.4L12 4Z" />
      <path d="M12 10v4.2" />
      {dot(12, 17, 0.9)}
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.2 1.2" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.2-1.2" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2.2" />
      <path d="m3.8 7 8.2 6 8.2-6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  repeat: <path d="M17 2.5 20.5 6 17 9.5M3.5 11V9.5A3.5 3.5 0 0 1 7 6h13.5M7 21.5 3.5 18 7 14.5M20.5 13v1.5a3.5 3.5 0 0 1-3.5 3.5H3.5" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  terminal: <path d="M4 6.5 9.5 12 4 17.5M12 18h8" />,
  more: (
    <>
      {dot(5, 12, 1.25)}
      {dot(12, 12, 1.25)}
      {dot(19, 12, 1.25)}
    </>
  ),
  receipt: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  pause: <path d="M8 5v14M16 5v14" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20c.8-3.7 3.8-5.6 7.5-5.6s6.7 1.9 7.5 5.6" />
    </>
  ),
  download: <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 4 5.2 4 8.5s-1.4 6.1-4 8.5c-2.6-2.4-4-5.2-4-8.5s1.4-6.1 4-8.5Z" />
    </>
  ),
  play: <path d="M7 4.5v15l12-7.5-12-7.5Z" />,
  send: <path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" />,
};

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'name'> & {
  name: IconName;
  size?: number;
  strokeWidth?: number;
};

export function Icon({ name, size = 18, strokeWidth = 1.6, className, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `icon ${className}` : 'icon'}
      {...rest}
    >
      {ICONS[name]}
    </svg>
  );
}
