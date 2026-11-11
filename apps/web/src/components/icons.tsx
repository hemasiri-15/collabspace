import type { ReactNode } from 'react';

function Icon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const icons = {
  panelLeft: (
    <Icon>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </Icon>
  ),
  chevronUp: (
    <Icon>
      <path d="M6 15l6-6 6 6" />
    </Icon>
  ),
  chevronDown: (
    <Icon>
      <path d="M6 9l6 6 6-6" />
    </Icon>
  ),
  hand: (
    <Icon>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v8.2a6.8 6.8 0 0 1-6.8 6.8h-.4A6 6 0 0 1 5 16.2L3.3 12a1.5 1.5 0 0 1 2.6-1.4L8 13" />
    </Icon>
  ),
  select: (
    <Icon>
      <path d="M5 3l14 7-6 2-2 6z" />
    </Icon>
  ),
  rectangle: (
    <Icon>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
    </Icon>
  ),
  ellipse: (
    <Icon>
      <ellipse cx="12" cy="12" rx="8.5" ry="6.5" />
    </Icon>
  ),
  line: (
    <Icon>
      <path d="M5 19L19 5" />
    </Icon>
  ),
  arrow: (
    <Icon>
      <path d="M5 19L19 5M10 5h9v9" />
    </Icon>
  ),
  pen: (
    <Icon>
      <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
    </Icon>
  ),
  text: (
    <Icon>
      <path d="M5 6V5h14v1M12 5v14M9 19h6" />
    </Icon>
  ),
  sticky: (
    <Icon>
      <path d="M5 4h14v10l-6 6H5zM13 20v-6h6" />
    </Icon>
  ),
  image: (
    <Icon>
      <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01" />
    </Icon>
  ),
  assets: (
    <Icon>
      <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" />
    </Icon>
  ),
  frames: (
    <Icon>
      <rect x="3" y="4" width="8" height="7" rx="1.5" />
      <rect x="13" y="4" width="8" height="7" rx="1.5" />
      <rect x="3" y="13" width="8" height="7" rx="1.5" />
      <rect x="13" y="13" width="8" height="7" rx="1.5" />
    </Icon>
  ),
  plus: (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  ),
  minus: (
    <Icon>
      <path d="M5 12h14" />
    </Icon>
  ),
  fit: (
    <Icon>
      <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
    </Icon>
  ),
  sun: (
    <Icon>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
    </Icon>
  ),
  moon: (
    <Icon>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </Icon>
  ),
  palette: (
    <Icon>
      <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.3-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-3.9-4-7.2-9-7.2z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="10" cy="7.2" r="1" />
      <circle cx="14.5" cy="7.2" r="1" />
    </Icon>
  ),
  back: (
    <Icon>
      <path d="M15 5l-7 7 7 7" />
    </Icon>
  ),
  keyboard: (
    <Icon>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
    </Icon>
  ),
  undo: (
    <Icon>
      <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
    </Icon>
  ),
  redo: (
    <Icon>
      <path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />
    </Icon>
  ),
  trash: (
    <Icon>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Icon>
  ),
  lock: (
    <Icon>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  ),
  unlock: (
    <Icon>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </Icon>
  ),
  group: (
    <Icon>
      <rect x="4" y="4" width="9" height="9" rx="1.5" />
      <rect x="11" y="11" width="9" height="9" rx="1.5" />
      <path d="M4 17v3h3M17 4h3v3" />
    </Icon>
  ),
  ungroup: (
    <Icon>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="13" width="8" height="8" rx="1.5" />
    </Icon>
  ),
  duplicate: (
    <Icon>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </Icon>
  ),
  bringToFront: (
    <Icon>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 14V5a1 1 0 0 1 1-1h9" />
    </Icon>
  ),
  sendToBack: (
    <Icon>
      <rect x="4" y="4" width="12" height="12" rx="2" />
      <path d="M20 10v9a1 1 0 0 1-1 1h-9" />
    </Icon>
  ),
  alignLeft: (
    <Icon>
      <path d="M4 4v16" />
      <rect x="7" y="6" width="12" height="4" rx="1" />
      <rect x="7" y="14" width="7" height="4" rx="1" />
    </Icon>
  ),
  alignHCenter: (
    <Icon>
      <path d="M12 4v16" />
      <rect x="5" y="6" width="14" height="4" rx="1" />
      <rect x="8" y="14" width="8" height="4" rx="1" />
    </Icon>
  ),
  alignRight: (
    <Icon>
      <path d="M20 4v16" />
      <rect x="5" y="6" width="12" height="4" rx="1" />
      <rect x="10" y="14" width="7" height="4" rx="1" />
    </Icon>
  ),
  alignTop: (
    <Icon>
      <path d="M4 4h16" />
      <rect x="6" y="7" width="4" height="12" rx="1" />
      <rect x="14" y="7" width="4" height="7" rx="1" />
    </Icon>
  ),
  alignVMiddle: (
    <Icon>
      <path d="M4 12h16" />
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </Icon>
  ),
  alignBottom: (
    <Icon>
      <path d="M4 20h16" />
      <rect x="6" y="5" width="4" height="12" rx="1" />
      <rect x="14" y="10" width="4" height="7" rx="1" />
    </Icon>
  ),
  distributeH: (
    <Icon>
      <path d="M4 4v16M20 4v16" />
      <rect x="9.5" y="8" width="5" height="8" rx="1" />
    </Icon>
  ),
  distributeV: (
    <Icon>
      <path d="M4 4h16M4 20h16" />
      <rect x="8" y="9.5" width="8" height="5" rx="1" />
    </Icon>
  ),
  sparkle: (
    <Icon>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
      <path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" />
    </Icon>
  ),
  layers: (
    <Icon>
      <path d="M12 4l8 4-8 4-8-4 8-4z" />
      <path d="M4 12l8 4 8-4M4 16l8 4 8-4" />
    </Icon>
  ),
  moveUp: (
    <Icon>
      <path d="M12 19V6M6 11l6-6 6 6" />
    </Icon>
  ),
  moveDown: (
    <Icon>
      <path d="M12 5v13M6 13l6 6 6-6" />
    </Icon>
  ),
  star: (
    <Icon>
      <path d="M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7L12 4z" />
    </Icon>
  ),
  starFilled: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7L12 4z" />
    </svg>
  ),
  search: (
    <Icon>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Icon>
  ),
  download: (
    <Icon>
      <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
    </Icon>
  ),
  home: (
    <Icon>
      <path d="M4 11l8-7 8 7M6 10v10h12V10" />
    </Icon>
  ),
  folder: (
    <Icon>
      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    </Icon>
  ),
  grid: (
    <Icon>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </Icon>
  ),
} as const;
