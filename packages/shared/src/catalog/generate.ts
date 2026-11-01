import { loadLibrary, type Template, type TemplateInput } from '../templates';
import { COLLECTIONS, type CollectionId } from './collections';
import * as D from './designs';
import * as K from './decks';
import { hash32 } from './draw';
import type { NewBoardObject } from '../objects';
import { SCHEMES, type Scheme } from './schemes';
import {
  ARCH_TOPICS,
  EVENT_TOPICS,
  FLASH_SUBJECTS,
  PITCHES,
  PROJECT_TOPICS,
  QUOTE_TOPICS,
  RESEARCH_TALKS,
  RESUME_ROLES,
  STORY_TOPICS,
  TIP_TOPICS,
} from './topics';
import * as W from './whiteboards';
import * as R from './rich';
import { flagshipEntries } from './flagship';

/**
 * Deterministic generator for the built-in template catalogue.
 *
 * Every record is produced by a layout engine (draw.ts primitives, whiteboards.ts, designs.ts,
 * decks.ts) from authored topic copy (topics.ts). Records differ in structure (column sets, step
 * counts, branch counts, orientation, layout variant), in what they say (topic copy) and in
 * colour scheme. They are validated with the same schema as hand-made templates, and ids and
 * content fingerprints are checked for uniqueness. The same code always yields the same output,
 * which is what makes seeding idempotent.
 */

export interface CatalogRecord {
  template: Template;
  collection: CollectionId;
  /** Content fingerprint: changes when the template content changes (drives re-seeding). */
  contentHash: string;
  /** `flagship` for the hand-composed showcase set, otherwise `generated`. */
  source: 'generated' | 'flagship';
}

export interface Catalog {
  records: CatalogRecord[];
  rejected: Array<{ id: string; code: string; message: string }>;
}

const ORIGINAL = { kind: 'original' } as const;
const WB_THEME = { background: '#0d1015', ink: '#e6e9ef', accent: '#14b8a6' } as const;
const COLLECTION = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c])) as Record<
  CollectionId,
  (typeof COLLECTIONS)[number]
>;

type Page = { width: number; height: number; label: string };
const PAGES = {
  mood: { width: 1123, height: 794, label: 'Moodboard' },
  portrait: { width: 1080, height: 1350, label: 'Portrait post' },
  mag: { width: 794, height: 1123, label: 'Cover page' },
  poster: { width: 1123, height: 1587, label: 'Poster' },
  post: { width: 1080, height: 1080, label: 'Instagram post' },
  story: { width: 1080, height: 1920, label: 'Story' },
  invite: { width: 480, height: 672, label: 'Invitation' },
  a4: { width: 794, height: 1123, label: 'A4 page' },
  cards: { width: 1123, height: 794, label: 'Flashcard sheet' },
  card: { width: 1050, height: 600, label: 'Business card' },
  certificate: { width: 1123, height: 794, label: 'Certificate' },
  slide: { width: 1920, height: 1080, label: 'Slide 16:9' },
} as const satisfies Record<string, Page>;

interface Entry {
  collection: CollectionId;
  key: string;
  title: string;
  blurb: string;
  shape: string;
  tags: string[];
  scheme?: Scheme;
  page?: Page;
  objects?: NewBoardObject[];
  slides?: NewBoardObject[][];
  /** Part of the hand-composed flagship set (see flagship.ts). */
  flagship?: boolean;
}

const pickScheme = (n: number): Scheme => SCHEMES[n % SCHEMES.length]!;
const shiftOf = (...n: number[]) => n.reduce((a, b) => a * 7 + b, 3) % 6;

function toInput(e: Entry): TemplateInput {
  const meta = COLLECTION[e.collection];
  const id = `${e.collection}-${e.key}`.slice(0, 64).replace(/-+$/, '');
  const description = `${e.blurb} ${e.shape.charAt(0).toUpperCase()}${e.shape.slice(1)}.`;
  const tags = [
    ...new Set(
      [e.collection, meta.category, meta.editor, ...e.tags].map((t) =>
        t.toLowerCase().slice(0, 30),
      ),
    ),
  ].slice(0, 12);
  const base = {
    schemaVersion: 1 as const,
    id,
    version: 1,
    title: e.title.slice(0, 80),
    description: description.slice(0, 280),
    category: meta.category,
    tags,
    license: ORIGINAL,
  };
  if (meta.editor === 'whiteboard') {
    return { ...base, theme: WB_THEME, content: { editor: 'whiteboard', objects: e.objects! } };
  }
  const c = e.scheme!;
  const theme = { background: c.bg, ink: c.ink, accent: c.accent };
  const page = { ...e.page!, background: c.bg };
  if (meta.editor === 'design') {
    return { ...base, theme, page, content: { editor: 'design', objects: e.objects! } };
  }
  return {
    ...base,
    theme,
    page,
    content: {
      editor: 'presentation',
      slides: e.slides!.map((objects) => ({ objects })),
    },
  } as TemplateInput;
}

const slugWords = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2)
    .slice(0, 4);

/** Build every entry. Pure and deterministic. */
export function buildEntries(): Entry[] {
  const out: Entry[] = [];
  const topics = PROJECT_TOPICS;

  topics.forEach((t, ti) => {
    const tw = slugWords(t.name);
    // retrospectives
    (['classic', 'start-stop', 'four-ls'] as const).forEach((style, si) =>
      ([2, 3] as const).forEach((n, ni) => {
        const r = W.retro(t, style, n, shiftOf(ti, si, ni));
        const styleName =
          style === 'classic'
            ? 'Went well / improve'
            : style === 'start-stop'
              ? 'Start, stop, continue'
              : '4 Ls';
        out.push({
          collection: 'retrospective',
          key: `${t.slug}-${style}-${n}`,
          title: `${t.name} retro: ${styleName}`,
          blurb: `A team retrospective for ${t.name.toLowerCase()} with prompts you can edit.`,
          shape: r.shape,
          tags: ['retro', 'team', 'agile', style, ...tw],
          objects: r.objects,
        });
      }),
    );
    // kanban
    ([3, 4, 5] as const).forEach((cols, ci) =>
      (['sticky', 'card'] as const).forEach((cs, si) => {
        const r = W.kanban(t, cols, cs, shiftOf(ti, ci, si));
        out.push({
          collection: 'kanban',
          key: `${t.slug}-${cols}col-${cs}`,
          title: `${t.name} board: ${cols} columns, ${cs === 'card' ? 'cards' : 'notes'}`,
          blurb: `A kanban board pre-filled with the work of ${t.name.toLowerCase()}.`,
          shape: r.shape,
          tags: ['kanban', 'tasks', 'workflow', `${cols}-columns`, ...tw],
          objects: r.objects,
        });
      }),
    );
    // sprint planning
    ([true, false] as const).forEach((goal, gi) => {
      const r = W.sprintPlanning(t, goal, shiftOf(ti, gi));
      out.push({
        collection: 'sprint-planning',
        key: `${t.slug}-${goal ? 'goal' : 'plain'}`,
        title: `${t.name}: sprint planning${goal ? ' with goal' : ''}`,
        blurb: `Plan a sprint for ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['sprint', 'planning', 'agile', ...tw],
        objects: r.objects,
      });
    });
    // SWOT
    (['grid', 'bands'] as const).forEach((layout, li) => {
      const r = W.swot(t, layout, shiftOf(ti, li));
      out.push({
        collection: 'swot',
        key: `${t.slug}-${layout}`,
        title: `${t.name}: SWOT (${layout})`,
        blurb: `Weigh strengths, weaknesses, opportunities and threats for ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['swot', 'strategy', 'analysis', layout, ...tw],
        objects: r.objects,
      });
    });
    // flowcharts
    (['row', 'column', 'snake'] as const).forEach((o, oi) =>
      ([6, 8] as const).forEach((steps, si) => {
        const r = W.flowchart(t, o, steps, shiftOf(ti, oi, si));
        out.push({
          collection: 'flowchart',
          key: `${t.slug}-${o}-${steps}`,
          title: `${t.name} flowchart: ${steps} steps, ${o}`,
          blurb: `Map the steps of ${t.name.toLowerCase()}.`,
          shape: r.shape,
          tags: ['flowchart', 'process', 'steps', o, ...tw],
          objects: r.objects,
        });
      }),
    );
    // roadmaps
    (['timeline', 'lanes'] as const).forEach((layout, li) =>
      ([4, 6] as const).forEach((p, pi) => {
        const r = W.roadmap(t, layout, p, shiftOf(ti, li, pi));
        out.push({
          collection: 'project-roadmap',
          key: `${t.slug}-${layout}-${p}`,
          title: `${t.name} roadmap: ${p} ${p === 4 ? 'quarters' : 'months'}, ${layout}`,
          blurb: `Lay out ${t.name.toLowerCase()} over time.`,
          shape: r.shape,
          tags: ['roadmap', 'timeline', 'planning', layout, ...tw],
          objects: r.objects,
        });
      }),
    );
    // journeys
    ([5, 6] as const).forEach((stages, si) => {
      const r = W.journey(t, stages, shiftOf(ti, si));
      out.push({
        collection: 'user-journey',
        key: `${t.slug}-${stages}`,
        title: `${t.name}: journey map, ${stages} stages`,
        blurb: `Follow the experience of ${t.name.toLowerCase()} stage by stage.`,
        shape: r.shape,
        tags: ['journey', 'experience', 'ux', ...tw],
        objects: r.objects,
      });
    });
    // swimlane
    {
      const r = W.swimlane(t, shiftOf(ti));
      out.push({
        collection: 'swimlane',
        key: t.slug,
        title: `${t.name}: swim lane hand-offs`,
        blurb: `Show who does what in ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['swimlane', 'roles', 'process', ...tw],
        objects: r.objects,
      });
    }
    // mind maps
    ([5, 6, 8] as const).forEach((b, bi) =>
      ([false, true] as const).forEach((boxed, xi) => {
        const r = W.mindMap(t, b, boxed, shiftOf(ti, bi, xi));
        out.push({
          collection: 'mind-map',
          key: `${t.slug}-${b}-${boxed ? 'boxed' : 'open'}`,
          title: `${t.name} mind map: ${b} branches${boxed ? ', boxed' : ''}`,
          blurb: `Explore ideas around ${t.name.toLowerCase()}.`,
          shape: r.shape,
          tags: ['mind-map', 'ideas', 'thinking', `${b}-branches`, ...tw],
          objects: r.objects,
        });
      }),
    );
    // brainstorm
    ([3, 4] as const).forEach((n, ni) => {
      const r = W.brainstorm(t, n, shiftOf(ti, ni));
      out.push({
        collection: 'brainstorm',
        key: `${t.slug}-${n}`,
        title: `${t.name}: brainstorm, ${n} clusters`,
        blurb: `Generate and sort ideas for ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['brainstorm', 'ideas', 'workshop', ...tw],
        objects: r.objects,
      });
    });
    // report covers
    ([0, 1, 2] as const).forEach((layout) => {
      const c = pickScheme(ti + layout * 3);
      const r = D.reportCover(t, layout, c);
      out.push({
        collection: 'report-cover',
        key: `${t.slug}-${layout}`,
        title: `${t.name} report cover (${c.label})`,
        blurb: `A cover page for a ${t.name.toLowerCase()} report.`,
        shape: r.shape,
        tags: ['report', 'cover', 'document', c.id, ...tw],
        scheme: c,
        page: PAGES.a4,
        objects: r.objects,
      });
    });
    // status decks
    ([0, 1] as const).forEach((v) => {
      const c = pickScheme(ti * 2 + v + 1);
      const r = K.projectDeck(t, v, c);
      out.push({
        collection: 'status-deck',
        key: `${t.slug}-${v}`,
        title: `${t.name} status update (${c.label})`,
        blurb: `A short status deck for ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['status', 'update', 'deck', c.id, ...tw],
        scheme: c,
        page: PAGES.slide,
        slides: r.slides,
      });
    });
  });

  ARCH_TOPICS.forEach((a, ai) =>
    (['tiers', 'columns'] as const).forEach((dir, di) => {
      const r = W.architecture(a, dir, shiftOf(ai, di));
      out.push({
        collection: 'architecture',
        key: `${a.slug}-${dir}`,
        title: `${a.name}: ${dir === 'tiers' ? 'layered' : 'left to right'}`,
        blurb: `Diagram of a ${a.name.toLowerCase()} you can reshape.`,
        shape: r.shape,
        tags: ['architecture', 'diagram', 'systems', dir, ...slugWords(a.name)],
        objects: r.objects,
      });
    }),
  );

  STORY_TOPICS.forEach((st, si) =>
    ([3, 4] as const).forEach((cols, ci) =>
      ([true, false] as const).forEach((below, bi) => {
        const r = W.storyboard(st, cols, below, shiftOf(si, ci, bi));
        out.push({
          collection: 'storyboard',
          key: `${st.slug}-${cols}-${below ? 'below' : 'on'}`,
          title: `${st.name}: storyboard, ${cols} per row`,
          blurb: `Plan the scenes of a ${st.name.toLowerCase()}.`,
          shape: r.shape,
          tags: ['storyboard', 'video', 'scenes', ...slugWords(st.name)],
          objects: r.objects,
        });
      }),
    ),
  );

  EVENT_TOPICS.forEach((e, ei) => {
    ([0, 1, 2, 3, 4, 5] as const).forEach((layout) => {
      const c = pickScheme(ei + layout * 2);
      const r = D.poster(e, layout, c);
      out.push({
        collection: 'event-poster',
        key: `${e.slug}-${layout}`,
        title: `${e.name} poster (${c.label})`,
        blurb: `An event poster for ${e.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['poster', 'event', 'print', c.id, ...slugWords(e.name)],
        scheme: c,
        page: PAGES.poster,
        objects: r.objects,
      });
    });
    ([0, 1, 2] as const).forEach((layout) => {
      const c = pickScheme(ei + layout * 4 + 1);
      const r = D.invitation(e, layout, c);
      out.push({
        collection: 'invitation',
        key: `${e.slug}-${layout}`,
        title: `${e.name} invitation (${c.label})`,
        blurb: `An invitation to ${e.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['invitation', 'event', c.id, ...slugWords(e.name)],
        scheme: c,
        page: PAGES.invite,
        objects: r.objects,
      });
    });
  });

  TIP_TOPICS.forEach((t, ti) => {
    ([0, 1, 2, 3, 4] as const).forEach((layout) => {
      const c = pickScheme(ti + layout * 3);
      const r = D.socialPost(t, layout, c);
      out.push({
        collection: 'instagram-post',
        key: `${t.slug}-${layout}`,
        title: `${t.name} post (${c.label})`,
        blurb: `A square social post of ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['instagram', 'social', 'tips', c.id, ...slugWords(t.name)],
        scheme: c,
        page: PAGES.post,
        objects: r.objects,
      });
    });
    ([0, 1, 2] as const).forEach((layout) => {
      const c = pickScheme(ti * 2 + layout + 2);
      const r = D.story(t, layout, c);
      out.push({
        collection: 'instagram-story',
        key: `${t.slug}-${layout}`,
        title: `${t.name} story (${c.label})`,
        blurb: `A vertical story about ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['story', 'social', 'vertical', c.id, ...slugWords(t.name)],
        scheme: c,
        page: PAGES.story,
        objects: r.objects,
      });
    });
    ([0, 1] as const).forEach((v) => {
      const c = pickScheme(ti + v * 5 + 3);
      const r = K.lessonDeck(t, v, c);
      out.push({
        collection: 'lesson-deck',
        key: `${t.slug}-${v}`,
        title: `${t.name} lesson (${c.label})`,
        blurb: `A short lesson on ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['lesson', 'teaching', 'deck', c.id, ...slugWords(t.name)],
        scheme: c,
        page: PAGES.slide,
        slides: r.slides,
      });
    });
  });

  QUOTE_TOPICS.forEach((q, qi) =>
    [0, 1, 2].forEach((line) =>
      ([0, 1] as const).forEach((layout) => {
        const c = pickScheme(qi * 3 + line + layout * 5);
        const r = D.quotePost(q, line, layout, c);
        out.push({
          collection: 'quote-post',
          key: `${q.slug}-${line}-${layout}`,
          title: `${q.heading} quote post ${line + 1} (${c.label})`,
          blurb: `A quote post with an original line about ${q.heading.toLowerCase()}.`,
          shape: r.shape,
          tags: ['quote', 'social', 'post', c.id, ...slugWords(q.heading)],
          scheme: c,
          page: PAGES.post,
          objects: r.objects,
        });
      }),
    ),
  );

  RESUME_ROLES.forEach((r0, ri) => {
    ([0, 1, 2] as const).forEach((layout) => {
      const c = pickScheme(ri + layout * 4);
      const r = D.resume(r0, layout, c);
      out.push({
        collection: 'resume',
        key: `${r0.slug}-${layout}`,
        title: `${r0.title} résumé (${c.label})`,
        blurb: `A résumé for a ${r0.title.toLowerCase()}, with placeholder details.`,
        shape: r.shape,
        tags: ['resume', 'cv', 'career', c.id, ...slugWords(r0.title)],
        scheme: c,
        page: PAGES.a4,
        objects: r.objects,
      });
    });
    ([0, 1, 2] as const).forEach((layout) => {
      const c = pickScheme(ri * 2 + layout + 1);
      const r = D.businessCard(r0, layout, c);
      out.push({
        collection: 'business-card',
        key: `${r0.slug}-${layout}`,
        title: `${r0.title} business card (${c.label})`,
        blurb: `A business card for a ${r0.title.toLowerCase()}.`,
        shape: r.shape,
        tags: ['business-card', 'branding', 'print', c.id, ...slugWords(r0.title)],
        scheme: c,
        page: PAGES.card,
        objects: r.objects,
      });
    });
  });

  FLASH_SUBJECTS.forEach((f, fi) =>
    ([0, 1] as const).forEach((layout) => {
      const c = pickScheme(fi + layout * 3);
      const r = D.flashcards(f, layout, c);
      out.push({
        collection: 'flashcards',
        key: `${f.slug}-${layout}`,
        title: `${f.name} flashcards (${c.label})`,
        blurb: `Flashcards for ${f.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['flashcards', 'study', 'learning', c.id, ...slugWords(f.name)],
        scheme: c,
        page: PAGES.cards,
        objects: r.objects,
      });
    }),
  );

  RESEARCH_TALKS.forEach((t, ti) =>
    ([0, 1, 2] as const).forEach((v) => {
      const c = pickScheme(ti * 3 + v);
      const r = K.researchDeck(t, v, c);
      out.push({
        collection: 'research-deck',
        key: `${t.slug}-${v}`,
        title: `${t.name}: research talk (${c.label})`,
        blurb: `A research presentation on ${t.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['research', 'academic', 'deck', c.id, ...slugWords(t.name)],
        scheme: c,
        page: PAGES.slide,
        slides: r.slides,
      });
    }),
  );

  PITCHES.forEach((p, pi) =>
    ([0, 1, 2] as const).forEach((v) => {
      const c = pickScheme(pi * 3 + v + 4);
      const r = K.pitchDeck(p, v, c);
      out.push({
        collection: 'pitch-deck',
        key: `${p.slug}-${v}`,
        title: `${p.name} pitch deck (${c.label})`,
        blurb: `A pitch deck for ${p.name.toLowerCase()}.`,
        shape: r.shape,
        tags: ['pitch', 'startup', 'deck', c.id, ...slugWords(p.name)],
        scheme: c,
        page: PAGES.slide,
        slides: r.slides,
      });
    }),
  );

  R.FILM_TOPICS.forEach((f, fi) =>
    ([0, 1, 2, 3] as const).forEach((l) => {
      const dark = SCHEMES.filter((x) => x.mode === 'dark');
      const c = dark[(fi + l) % dark.length]!;
      const r = R.cinematicPoster(f, l, c);
      out.push({
        collection: 'cinematic-poster',
        key: `${f.slug}-${l}`,
        title: `${f.title.replace('\n', ' ')} (${c.label})`,
        blurb: `A film poster with atmospheric lighting for "${f.title.replace('\n', ' ')}".`,
        shape: r.shape,
        tags: ['film', 'poster', 'cinematic', c.id, ...slugWords(f.slug)],
        scheme: c,
        page: PAGES.poster,
        objects: r.objects,
      });
    }),
  );
  R.BIRTHDAY_TOPICS.forEach((b, bi) =>
    ([0, 1, 2] as const).forEach((l) => {
      const c = pickScheme(bi * 2 + l + 2);
      const r = R.birthdayPoster(b, l, c);
      out.push({
        collection: 'birthday-poster',
        key: `${b.slug}-${l}`,
        title: `${b.headline} ${b.age} (${c.label})`,
        blurb: `A birthday poster for turning ${b.age}.`,
        shape: r.shape,
        tags: ['birthday', 'party', 'celebration', c.id],
        scheme: c,
        page: PAGES.portrait,
        objects: r.objects,
      });
    }),
  );
  R.MAG_TOPICS.forEach((m, mi) =>
    ([0, 1, 2] as const).forEach((l) => {
      const c = pickScheme(mi + l * 3 + 1);
      const r = R.magazineCover(m, l, c);
      out.push({
        collection: 'magazine-cover',
        key: `${m.slug}-${l}`,
        title: `${m.masthead} cover: ${m.headline.replace('\n', ' ')} (${c.label})`,
        blurb: `An editorial magazine cover, "${m.headline.replace('\n', ' ')}".`,
        shape: r.shape,
        tags: ['magazine', 'editorial', 'cover', c.id, ...slugWords(m.slug)],
        scheme: c,
        page: PAGES.mag,
        objects: r.objects,
      });
    }),
  );
  R.MOOD_TOPICS.forEach((m, mi) =>
    ([0, 1, 2] as const).forEach((l) => {
      const c = pickScheme(mi + l + 4);
      const r = R.moodboard(m, l, c);
      out.push({
        collection: 'moodboard',
        key: `${m.slug}-${l}`,
        title: `${m.name} moodboard (${c.label})`,
        blurb: `A brand moodboard in the "${m.name}" palette.`,
        shape: r.shape,
        tags: ['moodboard', 'brand', 'colour', c.id, ...slugWords(m.slug)],
        scheme: c,
        page: PAGES.mood,
        objects: r.objects,
      });
    }),
  );
  R.AWARD_TOPICS.forEach((a, ai) =>
    ([0, 1, 2] as const).forEach((l) => {
      const c = pickScheme(ai * 2 + l);
      const r = R.certificate(a, l, c);
      out.push({
        collection: 'certificate',
        key: `${a.slug}-${l}`,
        title: `${a.title} (${c.label})`,
        blurb: `A ${a.title.toLowerCase()} you can personalise.`,
        shape: r.shape,
        tags: ['certificate', 'award', 'recognition', c.id, ...slugWords(a.slug)],
        scheme: c,
        page: PAGES.certificate,
        objects: r.objects,
      });
    }),
  );
  R.INFO_TOPICS.forEach((n, ni) =>
    ([0, 1, 2] as const).forEach((l) => {
      const c = pickScheme(ni + l * 4 + 2);
      const r = R.infographic(n, l, c);
      out.push({
        collection: 'infographic',
        key: `${n.slug}-${l}`,
        title: `${n.title}: infographic (${c.label})`,
        blurb: `An infographic with editable numbers: ${n.title.toLowerCase()}.`,
        shape: r.shape,
        tags: ['infographic', 'data', 'statistics', c.id, ...slugWords(n.slug)],
        scheme: c,
        page: PAGES.mag,
        objects: r.objects,
      });
    }),
  );

  for (const f of flagshipEntries()) out.push({ ...f, flagship: true });
  return out;
}

function canonical(t: Template): string {
  // 'thumb:3' versions the stored thumbnail format, so a thumbnail change re-seeds (updates) rows.
  return JSON.stringify([
    'thumb:3',
    t.title,
    t.description,
    t.category,
    t.tags,
    t.page ?? null,
    t.content,
  ]);
}

/** Generate and validate the whole catalogue. Nothing invalid or duplicated is returned. */
export function generateCatalog(): Catalog {
  const entries = buildEntries();
  // Titles must be unique so search results are distinguishable: number repeated ones.
  const seenTitles = new Map<string, number>();
  for (const e of entries) {
    const n = (seenTitles.get(e.title) ?? 0) + 1;
    seenTitles.set(e.title, n);
    if (n > 1) e.title = `${e.title} · v${n}`;
  }
  const collectionOf = new Map<string, CollectionId>();
  const flagshipIds = new Set<string>();
  const inputs = entries.map((e) => {
    const input = toInput(e);
    collectionOf.set(input.id, e.collection);
    if (e.flagship) flagshipIds.add(input.id);
    return input;
  });
  const lib = loadLibrary(inputs);
  const rejected = [...lib.rejected];
  const records: CatalogRecord[] = [];
  const titles = new Set<string>();
  const fingerprints = new Set<string>();
  for (const t of lib.templates) {
    const fp = canonical(t);
    if (titles.has(t.title)) {
      rejected.push({
        id: t.id,
        code: 'duplicate_title',
        message: `Duplicate title "${t.title}".`,
      });
      continue;
    }
    if (fingerprints.has(fp)) {
      rejected.push({
        id: t.id,
        code: 'duplicate_content',
        message: 'Content duplicates another template.',
      });
      continue;
    }
    titles.add(t.title);
    fingerprints.add(fp);
    records.push({
      template: t,
      collection: collectionOf.get(t.id)!,
      source: flagshipIds.has(t.id) ? 'flagship' : 'generated',
      contentHash: hash32(fp).toString(16).padStart(8, '0') + fp.length.toString(16),
    });
  }
  return { records, rejected };
}
