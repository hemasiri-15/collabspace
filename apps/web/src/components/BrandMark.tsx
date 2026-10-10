export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--brand-bg)" />
      <g fill="var(--accent)">
        <circle cx="9" cy="9" r="1.6" />
        <circle cx="16" cy="9" r="1.6" />
        <circle cx="23" cy="9" r="1.6" />
        <circle cx="9" cy="16" r="1.6" />
        <circle cx="9" cy="23" r="1.6" />
      </g>
      <path d="M15 15l9 3.2-3.8 1.6-1.6 3.8z" fill="var(--accent)" />
    </svg>
  );
}
