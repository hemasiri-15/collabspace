import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { type ArtName } from '@collabspace/shared';
import { BrandMark } from '../components/BrandMark';
import { DrawCanvas, newStrokeId } from '../play/DrawCanvas';
import type { PlayStroke } from '@collabspace/shared';
import { LESSONS, REFERENCE_ARTWORKS, getLesson, referenceSrc, type Guide } from './lessons';
import {
  completeStep,
  lessonDone,
  loadProgress,
  nextStep,
  saveProgress,
  setResume,
  streak,
  totalDone,
  type LearnProgress,
} from './progress';

const COLORS = ['#111827', '#ef4444', '#2563eb', '#16a34a', '#92400e'];
const WIDTHS = [2, 4, 8, 16];

function useProgress() {
  const [progress, setProgress] = useState<LearnProgress>(loadProgress);
  const [saved, setSaved] = useState(true);
  const update = (next: LearnProgress) => {
    setProgress(next);
    setSaved(saveProgress(next));
  };
  return { progress, update, saved };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="play-shell learn-shell">
      <header className="play-top">
        <Link to="/" className="play-brand" aria-label="Back to the dashboard">
          <BrandMark size={26} /> <span>CollabSpace</span>
        </Link>
        <Link to="/learn" className="btn btn-sm btn-ghost">
          Lessons
        </Link>
      </header>
      <main className="play-main">{children}</main>
    </div>
  );
}

const LOCAL_NOTE =
  'Your progress is saved in this browser on this device only. It is not synced, and clearing site data erases it.';

export function LearnHome() {
  const { progress, saved } = useProgress();
  const total = totalDone(progress);
  const run = streak(progress, new Date());
  const resume = nextStep(progress);
  const resumeLesson = resume ? getLesson(resume.lessonId) : undefined;
  useEffect(() => {
    document.title = 'Learn to draw · CollabSpace';
  }, []);
  return (
    <Shell>
      <h1>Learn to draw</h1>
      <p className="muted">
        Short guided exercises: trace a dashed guide, then try it on your own. There is no grading;
        you decide when a step is done.
      </p>
      <p className="play-note" role="note">
        {LOCAL_NOTE}
      </p>
      {!saved && (
        <p className="inline-error" role="alert">
          Your browser blocked saving, so progress will be lost when you leave this page.
        </p>
      )}
      <div className="learn-stats" aria-label="Your progress">
        <span>
          <strong>{total.done}</strong> of {total.total} steps done
        </span>
        <span>
          <strong>{run}</strong> day streak
        </span>
        {resume && resumeLesson && (
          <Link className="btn btn-primary" to={`/learn/${resume.lessonId}?step=${resume.stepId}`}>
            {total.done ? 'Continue' : 'Start'}: {resumeLesson.title}
          </Link>
        )}
      </div>
      <ul className="learn-grid">
        {LESSONS.map((l) => {
          const done = lessonDone(progress, l.id);
          return (
            <li key={l.id} className="play-card">
              <h2>{l.title}</h2>
              <p className="muted small">{l.summary}</p>
              <p className="small">
                {l.level} · about {l.minutes} min · {done}/{l.steps.length} steps
              </p>
              <progress value={done} max={l.steps.length} aria-label={`${l.title} progress`} />
              <Link className="btn btn-sm btn-primary" to={`/learn/${l.id}`}>
                {done === 0
                  ? 'Start lesson'
                  : done === l.steps.length
                    ? 'Practise again'
                    : 'Continue'}
              </Link>
            </li>
          );
        })}
        <li className="play-card">
          <h2>Trace an artwork</h2>
          <p className="muted small">
            Lay a built-in artwork under the canvas at any strength and draw over it.
          </p>
          <Link className="btn btn-sm btn-primary" to="/learn/trace">
            Open tracing practice
          </Link>
        </li>
      </ul>
    </Shell>
  );
}

function Practice({
  guide,
  reference,
  label,
}: {
  guide?: Guide;
  reference?: HTMLImageElement | null;
  label: string;
}) {
  const [strokes, setStrokes] = useState<PlayStroke[]>([]);
  const [color, setColor] = useState(COLORS[0]!);
  const [width, setWidth] = useState(4);
  const [alpha, setAlpha] = useState(0.5);
  const hasUnderlay = (guide && guide.length > 0) || !!reference;
  return (
    <div className="learn-practice">
      <DrawCanvas
        strokes={strokes}
        version={strokes.length}
        canDraw
        color={color}
        width={width}
        label={label}
        guide={guide}
        reference={reference ?? null}
        guideAlpha={alpha}
        onStroke={(s) => setStrokes((prev) => [...prev, { ...s, id: s.id || newStrokeId() }])}
      />
      <div className="play-tools" role="toolbar" aria-label="Drawing tools">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`play-swatch${c === color ? ' on' : ''}`}
            style={{ background: c }}
            aria-label={`Colour ${c}`}
            aria-pressed={c === color}
            onClick={() => setColor(c)}
          />
        ))}
        {WIDTHS.map((w) => (
          <button
            key={w}
            type="button"
            className={`btn btn-sm${w === width ? ' btn-primary' : ' btn-ghost'}`}
            aria-label={`Brush size ${w}`}
            aria-pressed={w === width}
            onClick={() => setWidth(w)}
          >
            {w}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={!strokes.length}
          onClick={() => setStrokes((s) => s.slice(0, -1))}
        >
          Undo
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={!strokes.length}
          onClick={() => setStrokes([])}
        >
          Clear
        </button>
        {hasUnderlay && (
          <label className="anim-field">
            Guide strength
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={alpha}
              aria-label="Guide strength"
              onChange={(e) => setAlpha(Number(e.target.value))}
            />
          </label>
        )}
        <span className="muted small" aria-live="polite">
          {strokes.length} {strokes.length === 1 ? 'stroke' : 'strokes'}
        </span>
      </div>
    </div>
  );
}

export function LearnLesson() {
  const { lessonId = '' } = useParams();
  const nav = useNavigate();
  const [query] = useSearchParams();
  const lesson = getLesson(lessonId);
  const { progress, update, saved } = useProgress();
  const initial = useMemo(() => {
    const wanted = query.get('step');
    const i = lesson?.steps.findIndex((s) => s.id === wanted) ?? -1;
    return i >= 0 ? i : 0;
  }, [lesson, query]);
  const [index, setIndex] = useState(initial);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.title = `${lesson?.title ?? 'Lesson'} · Learn`;
  }, [lesson]);

  if (!lesson) {
    return (
      <Shell>
        <div className="play-card play-center">
          <h1>Lesson not found</h1>
          <Link to="/learn" className="btn btn-primary">
            Back to lessons
          </Link>
        </div>
      </Shell>
    );
  }
  const step = lesson.steps[index]!;
  const isDone = (progress.done[lesson.id] ?? []).includes(step.id);
  const go = (i: number) => {
    setIndex(i);
    setAttempt((n) => n + 1);
    update(setResume(progress, lesson.id, lesson.steps[i]!.id));
  };

  return (
    <Shell>
      <p className="muted small">
        <Link to="/learn">Lessons</Link> / {lesson.title}
      </p>
      <h1>{step.title}</h1>
      <p className="muted small" aria-live="polite">
        Step {index + 1} of {lesson.steps.length}
        {isDone && ' · done'}
      </p>
      <p>{step.instruction}</p>
      <p className="play-note">Tip: {step.tip}</p>
      <Practice
        key={`${step.id}-${attempt}`}
        guide={step.guide}
        label={`Practice canvas: ${step.title}`}
      />
      <div className="play-actions learn-actions">
        <button className="btn btn-ghost" disabled={index === 0} onClick={() => go(index - 1)}>
          Previous step
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            update(completeStep(progress, lesson.id, step.id, new Date()));
            if (index + 1 < lesson.steps.length) {
              setIndex(index + 1);
              setAttempt((n) => n + 1);
            } else nav('/learn');
          }}
        >
          {index + 1 < lesson.steps.length ? 'Mark done and continue' : 'Mark done and finish'}
        </button>
        <button
          className="btn btn-ghost"
          disabled={index + 1 >= lesson.steps.length}
          onClick={() => go(index + 1)}
        >
          Skip step
        </button>
      </div>
      <p className="muted small">{LOCAL_NOTE}</p>
      {!saved && (
        <p className="inline-error" role="alert">
          Your browser blocked saving, so progress will be lost when you leave this page.
        </p>
      )}
    </Shell>
  );
}

export function LearnTrace() {
  const [name, setName] = useState<ArtName>(REFERENCE_ARTWORKS[0]!);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    document.title = 'Trace an artwork · Learn';
  }, []);
  useEffect(() => {
    const src = referenceSrc(name);
    if (!src) return setImg(null);
    const el = new Image();
    el.onload = () => setImg(el);
    el.src = src;
    return () => {
      el.onload = null;
    };
  }, [name]);
  return (
    <Shell>
      <p className="muted small">
        <Link to="/learn">Lessons</Link> / Trace an artwork
      </p>
      <h1>Trace an artwork</h1>
      <p className="muted">
        The artwork is only an underlay on this page. It is never saved or exported with your
        drawing.
      </p>
      <label className="play-field">
        <span>Artwork</span>
        <select
          value={name}
          onChange={(e) => {
            setImg(null);
            setName(e.target.value as ArtName);
          }}
          aria-label="Artwork"
        >
          {REFERENCE_ARTWORKS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <Practice reference={img} label={`Tracing canvas over the ${name} artwork`} />
    </Shell>
  );
}
