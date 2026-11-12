import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import {
  TIMELINE_LIMITS,
  addClip,
  clipAt,
  clipsOn,
  emptyTimeline,
  formatTime,
  moveClip,
  removeClip,
  removeMedia,
  setClipDuration,
  splitClip,
  totalMs,
  type Media,
  type Timeline,
  type TrackId,
} from './timeline';

const PX_PER_SEC = 60;
let counter = 0;
const uid = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

function kindOf(file: File): Media['kind'] | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return null;
}

function probeDuration(url: string, kind: 'video' | 'audio'): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    const done = (v: number | null) => {
      el.onloadedmetadata = null;
      el.onerror = null;
      el.removeAttribute('src');
      resolve(v);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () =>
      done(Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/**
 * A video planning workspace: a local media library, a two-track timeline and a preview.
 * It arranges and previews clips only. Nothing is rendered, exported or uploaded, and the files
 * live in this tab until it is closed.
 */
export function VideoWorkspace() {
  const [media, setMedia] = useState<Media[]>([]);
  const [timeline, setTimeline] = useState<Timeline>(emptyTimeline);
  const [selected, setSelected] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const total = totalMs(timeline);
  const byId = new Map(media.map((m) => [m.id, m]));

  useEffect(() => {
    document.title = 'Video · CollabSpace';
    const held = urls.current;
    return () => held.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // Playback advances the playhead in real time; it stops at the end.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      let end = false;
      setPlayhead((p) => {
        const next = p + dt;
        if (next >= total) {
          end = true;
          return total;
        }
        return next;
      });
      if (end) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    setNotice(null);
    const added: Media[] = [];
    let skipped = 0;
    for (const file of Array.from(files)) {
      const kind = kindOf(file);
      if (!kind || media.length + added.length >= TIMELINE_LIMITS.maxMedia) {
        skipped++;
        continue;
      }
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      const durationMs = kind === 'image' ? null : await probeDuration(url, kind);
      added.push({ id: uid(), name: file.name.slice(0, 120), kind, url, durationMs });
    }
    setMedia((m) => [...m, ...added]);
    if (skipped)
      setNotice(
        `${skipped} file${skipped === 1 ? ' was' : 's were'} skipped: only images, video and audio are accepted (up to ${TIMELINE_LIMITS.maxMedia} files).`,
      );
  };

  const place = (m: Media) => {
    const next = addClip(timeline, m, uid());
    if (next === timeline)
      setNotice(`A timeline can hold up to ${TIMELINE_LIMITS.maxClips} clips.`);
    setTimeline(next);
  };

  const selClip = timeline.clips.find((c) => c.id === selected) ?? null;
  const selMedia = selClip ? byId.get(selClip.mediaId) : undefined;
  const current = clipAt(timeline, 'video', playhead);
  const currentMedia = current ? byId.get(current.mediaId) : undefined;
  const audioNow = clipAt(timeline, 'audio', playhead);
  const videoEl = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = videoEl.current;
    if (!v || !current || currentMedia?.kind !== 'video') return;
    const want = (playhead - current.startMs) / 1000;
    if (Math.abs(v.currentTime - want) > 0.3) v.currentTime = want;
  }, [playhead, current, currentMedia]);

  const renderTrack = (id: TrackId, label: string) => (
    <div className="vid-track" role="group" aria-label={`${label} track`}>
      <span className="vid-track-label">{label}</span>
      <div className="vid-lane" style={{ width: Math.max(600, (total / 1000) * PX_PER_SEC + 120) }}>
        {clipsOn(timeline, id).map((c) => (
          <button
            key={c.id}
            type="button"
            className={`vid-clip vid-${byId.get(c.mediaId)?.kind ?? 'image'}${c.id === selected ? ' on' : ''}`}
            style={{
              left: (c.startMs / 1000) * PX_PER_SEC,
              width: Math.max(18, (c.durationMs / 1000) * PX_PER_SEC),
            }}
            aria-pressed={c.id === selected}
            onClick={() => setSelected(c.id)}
          >
            {byId.get(c.mediaId)?.name ?? 'Missing media'}
          </button>
        ))}
        <span className="vid-playhead" style={{ left: (playhead / 1000) * PX_PER_SEC }} />
      </div>
    </div>
  );

  return (
    <div className="play-shell">
      <header className="play-top">
        <Link to="/" className="play-brand" aria-label="Back to the dashboard">
          <BrandMark size={26} /> <span>CollabSpace</span>
        </Link>
      </header>
      <main className="play-main vid-main">
        <h1>Video workspace</h1>
        <p className="play-note" role="note">
          This is an arrangement and preview tool. It does <strong>not</strong> render or export
          video, and your files stay in this browser tab: nothing is uploaded or saved, and the
          timeline is lost when you leave.
        </p>
        {notice && (
          <p className="inline-error" role="status">
            {notice}
          </p>
        )}

        <div className="vid-grid">
          <section className="vid-library" aria-label="Media library">
            <h2>Media</h2>
            <label className="btn btn-sm btn-primary vid-add">
              Add files
              <input
                type="file"
                multiple
                accept="image/*,video/*,audio/*"
                aria-label="Add media files"
                hidden
                onChange={(e) => {
                  void addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {media.length === 0 && (
              <p className="muted small">
                No media yet. Add images, video or audio from your computer.
              </p>
            )}
            <ul>
              {media.map((m) => (
                <li key={m.id}>
                  <span className="vid-name" title={m.name}>
                    {m.name}
                  </span>
                  <span className="muted small">
                    {m.kind}
                    {m.durationMs ? ` · ${formatTime(m.durationMs)}` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => place(m)}
                    aria-label={`Add ${m.name} to timeline`}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    aria-label={`Remove ${m.name}`}
                    onClick={() => {
                      URL.revokeObjectURL(m.url);
                      setMedia((all) => all.filter((x) => x.id !== m.id));
                      setTimeline((t) => removeMedia(t, m.id));
                      setSelected(null);
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="vid-stage" aria-label="Preview">
            <div className="vid-screen">
              {currentMedia?.kind === 'image' && (
                <img src={currentMedia.url} alt={currentMedia.name} />
              )}
              {currentMedia?.kind === 'video' && (
                <video
                  ref={videoEl}
                  src={currentMedia.url}
                  muted
                  playsInline
                  aria-label={currentMedia.name}
                />
              )}
              {!currentMedia && (
                <p className="muted">
                  {timeline.clips.length
                    ? 'Nothing on the video track at this point.'
                    : 'Add a clip to preview it.'}
                </p>
              )}
            </div>
            <div className="vid-transport">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={total === 0}
                onClick={() => {
                  if (!playing && playhead >= total) setPlayhead(0);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? 'Pause' : 'Play'}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(1, total)}
                step={50}
                value={Math.min(playhead, Math.max(1, total))}
                aria-label="Playhead"
                disabled={total === 0}
                onChange={(e) => {
                  setPlaying(false);
                  setPlayhead(Number(e.target.value));
                }}
              />
              <span className="anim-count">
                {formatTime(playhead)} / {formatTime(total)}
              </span>
              {audioNow && (
                <span className="muted small">
                  Audio: {byId.get(audioNow.mediaId)?.name} (not played in preview)
                </span>
              )}
            </div>
          </section>
        </div>

        <section className="vid-timeline" aria-label="Timeline">
          {renderTrack('video', 'Video')}
          {renderTrack('audio', 'Audio')}
        </section>

        {selClip && (
          <section className="vid-inspector" aria-label="Selected clip">
            <strong>{selMedia?.name}</strong>
            <label className="anim-field">
              Start (ms)
              <input
                type="number"
                step={100}
                value={selClip.startMs}
                aria-label="Clip start in milliseconds"
                onChange={(e) =>
                  setTimeline(moveClip(timeline, selClip.id, Number(e.target.value)))
                }
              />
            </label>
            <label className="anim-field">
              Length (ms)
              <input
                type="number"
                step={100}
                value={selClip.durationMs}
                aria-label="Clip length in milliseconds"
                onChange={(e) =>
                  setTimeline(
                    setClipDuration(
                      timeline,
                      selClip.id,
                      Number(e.target.value),
                      selMedia?.durationMs ?? null,
                    ),
                  )
                }
              />
            </label>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                const next = splitClip(timeline, selClip.id, playhead, uid());
                if (next === timeline) setNotice('Move the playhead inside the clip to split it.');
                setTimeline(next);
              }}
            >
              Split at playhead
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setTimeline(removeClip(timeline, selClip.id));
                setSelected(null);
              }}
            >
              Delete clip
            </button>
          </section>
        )}
        <p className="muted small">
          Not available: rendering, MP4/WebM export, transitions, effects and saving projects.
        </p>
      </main>
    </div>
  );
}
