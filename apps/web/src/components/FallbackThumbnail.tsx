/** Deterministic hash of a string (FNV-1a), used to give each board a stable look. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A placeholder preview for boards that have no rendered thumbnail. The list API deliberately
 * returns no document content, so the picture is derived from the board id: stable across
 * reloads and distinct between boards, but it does not depict the board's real content.
 */
export function FallbackThumbnail({ id, objectCount }: { id: string; objectCount: number }) {
  let seed = hash(id);
  const next = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0;
    return seed / 0xffffffff;
  };
  const hue = Math.round(next() * 360);
  const shapes = Array.from({ length: 5 }, (_, i) => ({
    key: i,
    x: 40 + next() * 340,
    y: 30 + next() * 170,
    w: 50 + next() * 90,
    h: 36 + next() * 60,
    round: next() > 0.5,
    shift: Math.round(next() * 50) - 25,
  }));
  return (
    <svg
      className="thumb thumb-fallback"
      viewBox="0 0 480 270"
      aria-hidden="true"
      style={{ aspectRatio: '480 / 270' }}
    >
      {shapes.map((s) => {
        const color = `hsl(${(hue + s.shift + 360) % 360} 60% 60%)`;
        return s.round ? (
          <ellipse
            key={s.key}
            cx={s.x + s.w / 2}
            cy={s.y + s.h / 2}
            rx={s.w / 2}
            ry={s.h / 2}
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="2"
            strokeOpacity="0.7"
          />
        ) : (
          <rect
            key={s.key}
            x={s.x}
            y={s.y}
            width={s.w}
            height={s.h}
            rx="8"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="2"
            strokeOpacity="0.7"
          />
        );
      })}
      {objectCount === 0 && (
        <text x="240" y="140" textAnchor="middle" className="thumb-empty-label">
          Empty board
        </text>
      )}
    </svg>
  );
}
