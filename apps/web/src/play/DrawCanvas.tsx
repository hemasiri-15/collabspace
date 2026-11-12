import { useEffect, useRef } from 'react';
import { PLAY_LIMITS, type PlayStroke } from '@collabspace/shared';

const W = PLAY_LIMITS.canvasWidth;
const H = PLAY_LIMITS.canvasHeight;
/** Points closer than this (in canvas units) are dropped, which keeps strokes small. */
const MIN_STEP = 2.5;

let counter = 0;
export const newStrokeId = () =>
  `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function paintStroke(ctx: CanvasRenderingContext2D, s: PlayStroke): void {
  const p = s.points;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (p.length <= 2) {
    ctx.beginPath();
    ctx.arc(p[0]!, p[1]!, s.width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
  ctx.stroke();
}

interface Props {
  strokes: readonly PlayStroke[];
  version: number;
  /** When true the drawer can draw; otherwise the canvas only shows. */
  canDraw: boolean;
  color: string;
  width: number;
  onStroke: (s: PlayStroke) => void;
  label: string;
  /** Tracing aids (used by lessons): faint dashed guide lines and/or a reference picture. */
  guide?: readonly (readonly number[])[];
  reference?: HTMLImageElement | null;
  /** 0..1 strength of the guide and reference. */
  guideAlpha?: number;
}

export function paintUnderlay(
  ctx: CanvasRenderingContext2D,
  guide: readonly (readonly number[])[] | undefined,
  reference: HTMLImageElement | null | undefined,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  if (reference && reference.complete && reference.naturalWidth > 0) {
    const k = Math.min(W / reference.naturalWidth, H / reference.naturalHeight);
    const w = reference.naturalWidth * k;
    const h = reference.naturalHeight * k;
    ctx.drawImage(reference, (W - w) / 2, (H - h) / 2, w, h);
  }
  if (guide) {
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineCap = 'round';
    for (const line of guide) {
      if (line.length < 4) continue;
      ctx.beginPath();
      ctx.moveTo(line[0]!, line[1]!);
      for (let i = 2; i < line.length; i += 2) ctx.lineTo(line[i]!, line[i + 1]!);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The shared drawing surface: a fixed logical size, scaled by CSS, so everyone sees the same picture. */
export function DrawCanvas({
  strokes,
  version,
  canDraw,
  color,
  width,
  onStroke,
  label,
  guide,
  reference,
  guideAlpha = 0.5,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<number[] | null>(null);
  const liveStyle = useRef({ color, width });
  liveStyle.current = { color, width };

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    paintUnderlay(ctx, guide, reference, guideAlpha);
    for (const s of strokes) paintStroke(ctx, s);
    if (live.current && live.current.length >= 2) {
      paintStroke(ctx, { id: 'live', ...liveStyle.current, points: live.current });
    }
  }, [strokes, version, guide, reference, guideAlpha]);

  const toCanvas = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    return [Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y))];
  };
  const redrawLive = () => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    paintUnderlay(ctx, guide, reference, guideAlpha);
    for (const s of strokes) paintStroke(ctx, s);
    if (live.current) paintStroke(ctx, { id: 'live', ...liveStyle.current, points: live.current });
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toCanvas(e);
    live.current = [Math.round(x), Math.round(y)];
    redrawLive();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pts = live.current;
    if (!pts) return;
    const [x, y] = toCanvas(e);
    const lx = pts[pts.length - 2]!;
    const ly = pts[pts.length - 1]!;
    if (Math.hypot(x - lx, y - ly) < MIN_STEP) return;
    if (pts.length >= PLAY_LIMITS.maxStrokeNumbers) return finish();
    pts.push(Math.round(x), Math.round(y));
    redrawLive();
  };
  const finish = () => {
    const pts = live.current;
    live.current = null;
    if (!pts) return;
    onStroke({
      id: newStrokeId(),
      color: liveStyle.current.color,
      width: liveStyle.current.width,
      points: pts,
    });
  };

  return (
    <canvas
      ref={ref}
      className={`play-canvas${canDraw ? ' can-draw' : ''}`}
      width={W}
      height={H}
      role="img"
      aria-label={label}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
    />
  );
}
