import { memo, useId, useMemo } from 'react';
import { linearGradientLine, parseGradient, renderArtSvg, type Thumb } from '@collabspace/shared';

const MAX_THUMB_ART_SIDE = 360;

/** Built-in artwork as an isolated image (its own document, so its ids cannot clash). */
function artHref(src: string, w: number, h: number): string | null {
  const k = Math.min(1, MAX_THUMB_ART_SIDE / Math.max(w, h, 1));
  const svg = renderArtSvg(src, Math.max(8, w * k), Math.max(8, h * k), 't');
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}

/** Draws a catalogue thumbnail from its stored geometry. Pure SVG: no content download, no images. */
export const CatalogThumb = memo(function CatalogThumb({ thumb }: { thumb: Thumb }) {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  // Artwork is generated once per thumbnail, not on every render.
  const art = useMemo(() => {
    const out = new Map<number, string>();
    thumb.items.forEach(([kind, x, y, w, h, , src], i) => {
      void x;
      void y;
      if (kind === 8 && typeof src === 'string') {
        const href = artHref(src, w, h);
        if (href) out.set(i, href);
      }
    });
    return out;
  }, [thumb]);
  return (
    <svg
      className="catalog-thumb"
      viewBox={`0 0 ${thumb.w} ${thumb.h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <rect width={thumb.w} height={thumb.h} fill={thumb.bg} />
      {thumb.items.map(([kind, x, y, w, h, c, label, size], i) => {
        if ((kind === 6 || kind === 7) && typeof label === 'string') {
          const g = parseGradient(label);
          const gid = `${uid}g${i}`;
          const fill = g ? `url(#${gid})` : c;
          const radius = typeof size === 'number' ? size : 0;
          let def = null;
          if (g?.kind === 'radial') {
            def = (
              <radialGradient
                id={gid}
                gradientUnits="userSpaceOnUse"
                cx={x + w / 2}
                cy={y + h / 2}
                r={Math.max(w, h) / 2}
              >
                {g.stops.map((s, k) => (
                  <stop key={k} offset={s.at} stopColor={s.color} />
                ))}
              </radialGradient>
            );
          } else if (g) {
            const l = linearGradientLine(g.angle, x, y, w, h);
            def = (
              <linearGradient
                id={gid}
                gradientUnits="userSpaceOnUse"
                x1={l.x1}
                y1={l.y1}
                x2={l.x2}
                y2={l.y2}
              >
                {g.stops.map((s, k) => (
                  <stop key={k} offset={s.at} stopColor={s.color} />
                ))}
              </linearGradient>
            );
          }
          return (
            <g key={i}>
              {def && <defs>{def}</defs>}
              {kind === 6 ? (
                <rect
                  x={x}
                  y={y}
                  width={Math.max(w, 1)}
                  height={Math.max(h, 1)}
                  rx={radius || undefined}
                  fill={fill}
                />
              ) : (
                <ellipse
                  cx={x + w / 2}
                  cy={y + h / 2}
                  rx={Math.max(w / 2, 1)}
                  ry={Math.max(h / 2, 1)}
                  fill={fill}
                />
              )}
            </g>
          );
        }
        if (kind === 8) {
          const href = art.get(i);
          const radius = typeof size === 'number' ? size : 0;
          const clip = `${uid}c${i}`;
          if (!href) {
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={Math.max(w, 1)}
                height={Math.max(h, 1)}
                rx={radius || undefined}
                fill={c}
                fillOpacity={0.35}
              />
            );
          }
          return (
            <g key={i}>
              {radius > 0 && (
                <clipPath id={clip}>
                  <rect x={x} y={y} width={Math.max(w, 1)} height={Math.max(h, 1)} rx={radius} />
                </clipPath>
              )}
              <image
                x={x}
                y={y}
                width={Math.max(w, 1)}
                height={Math.max(h, 1)}
                preserveAspectRatio="none"
                href={href}
                clipPath={radius > 0 ? `url(#${clip})` : undefined}
              />
            </g>
          );
        }
        if (kind === 4)
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={Math.max(w, 1)}
              height={Math.max(h, 1)}
              rx={6}
              fill="none"
              stroke={c}
              strokeWidth={Math.max(thumb.w / 260, 1.5)}
            />
          );
        if (kind === 5)
          return (
            <ellipse
              key={i}
              cx={x + w / 2}
              cy={y + h / 2}
              rx={Math.max(w / 2, 1)}
              ry={Math.max(h / 2, 1)}
              fill="none"
              stroke={c}
              strokeWidth={Math.max(thumb.w / 260, 1.5)}
            />
          );
        if (kind === 0)
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={Math.max(w, 1)}
              height={Math.max(h, 1)}
              fill={c}
              fillOpacity={1}
            />
          );
        if (kind === 1)
          return (
            <ellipse
              key={i}
              cx={x + w / 2}
              cy={y + h / 2}
              rx={Math.max(w / 2, 1)}
              ry={Math.max(h / 2, 1)}
              fill={c}
              fillOpacity={1}
            />
          );
        if (kind === 2)
          return (
            <line
              key={i}
              x1={x}
              y1={y}
              x2={x + w}
              y2={y + h}
              stroke={c}
              strokeWidth={Math.max(thumb.w / 220, 2)}
            />
          );
        if (kind === 3 && typeof label === 'string' && typeof size === 'number')
          return (
            <text
              key={i}
              x={x}
              y={y + size}
              fontSize={size}
              fill={c}
              fontFamily="Inter, system-ui, sans-serif"
              fontWeight={600}
              textLength={w}
              lengthAdjust="spacingAndGlyphs"
            >
              {label}
            </text>
          );
        return (
          <rect
            key={i}
            x={x}
            y={y + h * 0.3}
            width={Math.max(w, 1)}
            height={Math.max(h * 0.4, 2)}
            rx={2}
            fill={c}
            fillOpacity={0.7}
          />
        );
      })}
    </svg>
  );
});
