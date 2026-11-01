import type { ProjectRefObject } from '@collabspace/shared';
import { getProjectPreview } from './projectPreviews';
import { fontString } from './text';

const HEADER = 44;
const KIND_LABEL: Record<string, string> = {
  whiteboard: 'Whiteboard',
  design: 'Design',
  presentation: 'Presentation',
  workspace: 'Workspace',
};

const clip = (ctx: CanvasRenderingContext2D, text: string, max: number): string => {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
};

/** Draw one workspace card: frame, title bar and the project's linked preview. */
export function drawProjectCard(ctx: CanvasRenderingContext2D, obj: ProjectRefObject, ink: string) {
  const { x, y, width: w, height: h } = obj;
  if (w <= 0 || h <= 0) return;
  const preview = getProjectPreview(obj.boardId);
  const title = preview?.title ?? obj.title;
  const kind = preview?.kind ?? obj.projectKind ?? '';
  const header = Math.min(HEADER, h / 2);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.clip();

  // Title bar.
  ctx.fillStyle = '#f1f3f8';
  ctx.fillRect(x, y, w, header);
  ctx.fillStyle = '#1b2230';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = fontString(Math.min(18, header * 0.42), 600);
  const badge = KIND_LABEL[kind] ?? '';
  const badgeW = badge ? ctx.measureText(badge).width + 24 : 0;
  ctx.fillText(clip(ctx, title, w - 32 - badgeW), x + 16, y + header / 2);
  if (badge) {
    ctx.font = fontString(Math.min(13, header * 0.3), 600);
    const bw = ctx.measureText(badge).width + 16;
    ctx.fillStyle = 'rgba(94,110,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x + w - bw - 12, y + header / 2 - 11, bw, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#4650d8';
    ctx.textAlign = 'center';
    ctx.fillText(badge, x + w - bw / 2 - 12, y + header / 2 + 0.5);
  }

  // Body.
  const bx = x;
  const by = y + header;
  const bw = w;
  const bh = h - header;
  ctx.fillStyle = '#e9ecf3';
  ctx.fillRect(bx, by, bw, bh);
  ctx.textAlign = 'center';
  if (preview?.status === 'ready' && preview.image && preview.width > 0 && preview.height > 0) {
    const pad = 10;
    const scale = Math.min((bw - pad * 2) / preview.width, (bh - pad * 2) / preview.height);
    const dw = preview.width * scale;
    const dh = preview.height * scale;
    ctx.drawImage(preview.image, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#5b6578';
    ctx.font = fontString(Math.max(12, Math.min(18, bh * 0.08)), 500);
    const message =
      preview?.status === 'missing'
        ? 'This project no longer exists'
        : preview?.status === 'error'
          ? 'Preview unavailable'
          : preview?.status === 'ready'
            ? 'Nothing to preview yet'
            : 'Loading preview…';
    ctx.fillText(message, bx + bw / 2, by + bh / 2);
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = ink === '#e6e9ef' ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.stroke();
  ctx.restore();
}
