import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import {
  ANIMATION_LIMITS,
  frameDurationMs,
  totalDurationMs,
  type PageSpec,
} from '@collabspace/shared';
import { ANIMATION_EXPORTS, exportAnimationGif } from '../animate/exportGif';
import { ONION_LIMITS, type OnionSettings } from '../animate/onion';
import { usePlayback } from '../animate/playback';
import { drawPage } from '../board/pageExport';
import { preloadImages } from '../canvas/imageCache';
import { useDocVersion } from '../hooks/useHistory';
import { downloadBlob } from '../board/download';

interface Props {
  doc: BoardDoc;
  page: PageSpec;
  slideIds: readonly string[];
  active: string | null;
  onSelect: (id: string) => void;
  onError: (message: string) => void;
  onion: OnionSettings;
  onOnion: (next: OnionSettings) => void;
  title: string;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms % 100 === 0 ? 1 : 2)}s`;

/** The animation timeline controls: playback, timing, onion skin and GIF export. */
export function AnimateDock({
  doc,
  page,
  slideIds,
  active,
  onSelect,
  onError,
  onion,
  onOnion,
  title,
}: Props) {
  const spec = useSyncExternalStore(
    (l) => doc.subscribe(l),
    () => doc.getAnimation(),
  );
  const version = useDocVersion(doc);
  const player = usePlayback(slideIds, spec);
  const activeIndex = active ? slideIds.indexOf(active) : -1;
  const [exporting, setExporting] = useState<{ stage: string; done: number; total: number } | null>(
    null,
  );
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [showPreview, setShowPreview] = useState(false);

  const change = (work: () => void) => {
    try {
      work();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'That could not be changed.');
    }
  };
  const setSpec = (patch: Partial<typeof spec>) =>
    change(() => doc.setAnimation({ ...spec, ...patch }));

  // Draw the preview: the playing frame, or the selected frame when idle.
  const previewId = player.playing ? slideIds[player.index] : (active ?? slideIds[0]);
  useEffect(() => {
    if (!showPreview || !preview.current || !previewId) return;
    let cancelled = false;
    const objects = doc.getObjectsForSlide(previewId);
    void preloadImages(objects).then(() => {
      if (cancelled || !preview.current) return;
      try {
        drawPage(preview.current, objects, page, Math.min(1, 360 / page.width));
      } catch {
        /* a frame that cannot be drawn leaves the previous picture */
      }
    });
    return () => {
      cancelled = true;
    };
  }, [doc, page, previewId, showPreview, version]);

  // Leaving a play-through leaves the editor on the frame that was showing.
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !player.playing) {
      const id = slideIds[player.index];
      if (id) onSelect(id);
    }
    wasPlaying.current = player.playing;
  }, [player.playing, player.index, slideIds, onSelect]);
  useEffect(() => () => abort.current?.abort(), []);

  const total = totalDurationMs(spec, slideIds);
  const here = active ? frameDurationMs(spec, active) : 0;
  const hasCustom = !!active && spec.frameMs[active] !== undefined;

  const runExport = async () => {
    abort.current = new AbortController();
    setExporting({ stage: 'Rendering', done: 0, total: slideIds.length });
    try {
      const blob = await exportAnimationGif(doc, slideIds, page, spec, {
        maxSide: 720,
        signal: abort.current.signal,
        onProgress: (stage, done, tot) =>
          setExporting({ stage: stage === 'render' ? 'Rendering' : 'Encoding', done, total: tot }),
      });
      downloadBlob(`${title.replace(/[^\w-]+/g, '-').slice(0, 60) || 'animation'}.gif`, blob);
    } catch (err) {
      if (!abort.current?.signal.aborted)
        onError(err instanceof Error ? err.message : 'The GIF could not be created.');
    } finally {
      setExporting(null);
      abort.current = null;
    }
  };

  return (
    <section className="anim-dock" aria-label="Animation timeline">
      {showPreview && (
        <div className="anim-preview">
          <canvas
            ref={preview}
            role="img"
            aria-label={`Preview of frame ${(player.playing ? player.index : activeIndex) + 1}`}
          />
        </div>
      )}
      <div className="anim-row">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => {
            if (player.playing) return player.pause();
            setShowPreview(true);
            player.play(activeIndex >= 0 ? activeIndex : 0);
          }}
          disabled={slideIds.length < 2 && !player.playing}
          aria-label={player.playing ? 'Pause' : 'Play animation'}
        >
          {player.playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={activeIndex <= 0 || player.playing}
          onClick={() => onSelect(slideIds[activeIndex - 1]!)}
          aria-label="Previous frame"
        >
          ‹
        </button>
        <span className="anim-count" aria-live="polite">
          Frame {Math.max(0, player.playing ? player.index : activeIndex) + 1} / {slideIds.length}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={activeIndex < 0 || activeIndex >= slideIds.length - 1 || player.playing}
          onClick={() => onSelect(slideIds[activeIndex + 1]!)}
          aria-label="Next frame"
        >
          ›
        </button>
        <span className="muted small">Length {seconds(total)}</span>
        <label className="anim-field">
          Frame rate
          <select
            value={spec.fps}
            onChange={(e) => setSpec({ fps: Number(e.target.value) })}
            aria-label="Frame rate"
          >
            {[1, 2, 4, 6, 8, 10, 12, 15, 24]
              .filter((n) => n >= ANIMATION_LIMITS.minFps && n <= ANIMATION_LIMITS.maxFps)
              .map((n) => (
                <option key={n} value={n}>
                  {n} fps
                </option>
              ))}
          </select>
        </label>
        <label className="anim-check">
          <input
            type="checkbox"
            checked={spec.loop}
            onChange={(e) => setSpec({ loop: e.target.checked })}
          />
          Loop
        </label>
        <label className="anim-check">
          <input
            type="checkbox"
            checked={showPreview}
            onChange={(e) => setShowPreview(e.target.checked)}
          />
          Preview
        </label>
      </div>

      <div className="anim-row">
        <label className="anim-field">
          This frame (ms)
          <input
            type="number"
            min={ANIMATION_LIMITS.minFrameMs}
            max={ANIMATION_LIMITS.maxFrameMs}
            step={10}
            value={here}
            disabled={!active}
            aria-label="Frame duration in milliseconds"
            onChange={(e) => {
              const ms = Math.round(Number(e.target.value));
              if (!active || !Number.isFinite(ms)) return;
              setSpec({
                frameMs: {
                  ...spec.frameMs,
                  [active]: Math.min(
                    ANIMATION_LIMITS.maxFrameMs,
                    Math.max(ANIMATION_LIMITS.minFrameMs, ms),
                  ),
                },
              });
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={!hasCustom}
          onClick={() => {
            if (!active) return;
            const { [active]: _drop, ...rest } = spec.frameMs;
            setSpec({ frameMs: rest });
          }}
        >
          Use frame rate
        </button>
        <label className="anim-check">
          <input
            type="checkbox"
            checked={onion.enabled}
            onChange={(e) => onOnion({ ...onion, enabled: e.target.checked })}
          />
          Onion skin
        </label>
        <label className="anim-field">
          Before
          <select
            value={onion.before}
            disabled={!onion.enabled}
            onChange={(e) => onOnion({ ...onion, before: Number(e.target.value) })}
            aria-label="Onion skin frames before"
          >
            {Array.from({ length: ONION_LIMITS.before + 1 }, (_, n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="anim-field">
          After
          <select
            value={onion.after}
            disabled={!onion.enabled}
            onChange={(e) => onOnion({ ...onion, after: Number(e.target.value) })}
            aria-label="Onion skin frames after"
          >
            {Array.from({ length: ONION_LIMITS.after + 1 }, (_, n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <span className="anim-spacer" />
        {exporting ? (
          <>
            <span className="small" role="status">
              {exporting.stage} {exporting.done}/{exporting.total}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => abort.current?.abort()}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => void runExport()}
            disabled={slideIds.length === 0}
          >
            Export GIF
          </button>
        )}
      </div>
      <details className="anim-formats">
        <summary>Export formats</summary>
        <ul>
          {ANIMATION_EXPORTS.map((f) => (
            <li key={f.id} className={f.available ? '' : 'muted'}>
              <strong>{f.label}</strong> · {f.available ? 'available' : 'unavailable'} · {f.note}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
