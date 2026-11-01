import type { Scheme } from './schemes';
import {
  archPoster,
  cinePoster,
  magazineCover,
  type ArchTopic,
  type CineTopic,
  type CoverTopic,
} from './flagshipPosters';
import {
  albumPoster,
  birthdayCollage,
  invitation,
  moodboardMosaic,
  portfolioCover,
  resumeSidebar,
  squarePost,
  storyPost,
  videoThumbnail,
  type AlbumTopic,
  type BirthdayTopic,
  type InviteTopic,
  type MoodTopicRich,
  type PortfolioTopic,
  type PostTopic,
  type ResumeTopic,
  type StoryTopic,
  type ThumbTopic,
} from './flagshipSocial';
import {
  journey,
  kanban,
  mindMap,
  roadmap,
  type JourneyPlan,
  type KanbanPlan,
  type MindMapPlan,
  type RoadmapPlan,
} from './flagshipBoards';
import { buildDeck, type DeckPlan } from './flagshipDecks';
import { FLAGSHIP_PAGES, PAL, type FlagshipEntry } from './flagshipKit';

const CINE: ReadonlyArray<[CineTopic, 0 | 1 | 2, Scheme]> = [
  [
    {
      slug: 'signal-deep',
      title: ['SIGNAL FROM', 'THE DEEP'],
      tagline: 'Something answered.',
      genre: 'A deep-sea thriller',
      credits: 'A film by Imani Rosewood · Score by The Quiet Hours',
      release: 'Autumn 2027',
      art: 'aurora',
      seed: 3,
    },
    0,
    PAL.violetNoir,
  ],
  [
    {
      slug: 'long-way-home',
      title: ['THE LONG', 'WAY HOME'],
      tagline: 'Every road remembers.',
      genre: 'An odyssey',
      credits: 'A film by Tomas Ekwueme · Photographed by Lina Brandt',
      release: 'Summer 2027',
      art: 'dunes',
      seed: 2,
    },
    1,
    PAL.ember,
  ],
  [
    {
      slug: 'after-rain-city',
      title: ['AFTER THE', 'RAIN CITY'],
      tagline: 'The lights came back different.',
      genre: 'A near-future noir',
      credits: 'A film by Noor Castellanos · Music by Halloway & Pike',
      release: 'Winter 2027',
      art: 'city',
      seed: 5,
    },
    2,
    PAL.crimson,
  ],
  [
    {
      slug: 'field-of-glass',
      title: ['FIELD OF', 'GLASS'],
      tagline: 'Some silence is built.',
      genre: 'A mountain drama',
      credits: 'A film by Priya Lindqvist · Edited by Oren Dacosta',
      release: 'Spring 2027',
      art: 'peaks',
      seed: 4,
    },
    1,
    PAL.midnight,
  ],
  [
    {
      slug: 'night-frequency',
      title: ['NIGHT', 'FREQUENCY'],
      tagline: 'Tune in. Do not look back.',
      genre: 'A synthwave heist',
      credits: 'A film by Kasimir Ode · Neon design by Mina Aoyama',
      release: 'Late 2027',
      art: 'synth',
      seed: 6,
    },
    0,
    PAL.violetNoir,
  ],
  [
    {
      slug: 'winter-orchard',
      title: ['WINTER', 'ORCHARD'],
      tagline: 'The trees keep secrets.',
      genre: 'A folk-horror',
      credits: 'A film by Edda Marchetti · Sound by Pia Vanterpool',
      release: 'This October',
      art: 'forest',
      seed: 7,
    },
    2,
    PAL.pine,
  ],
];

const ARCH: ReadonlyArray<[ArchTopic, Scheme]> = [
  [
    {
      slug: 'riverside-jazz',
      day: '14',
      month: 'Nov',
      title: ['Riverside', 'Jazz Night'],
      kicker: 'Live music series',
      details: [
        'Doors 7 pm · Music 8 pm',
        'The Boathouse, Quay Street',
        'Free entry, limited seats',
      ],
      cta: 'Reserve a seat',
      art: 'blobs',
      seed: 3,
    },
    PAL.terracotta,
  ],
  [
    {
      slug: 'design-summit',
      day: '06',
      month: 'Mar',
      title: ['Open Design', 'Summit'],
      kicker: 'One day, six talks',
      details: ['9:30 am to 5 pm', 'Studio Hall, North Campus', 'Lunch and workshops included'],
      cta: 'Get your pass',
      art: 'geo',
      seed: 4,
    },
    PAL.sky,
  ],
  [
    {
      slug: 'plant-fair',
      day: '22',
      month: 'Apr',
      title: ['Spring', 'Plant Fair'],
      kicker: 'Community market',
      details: ['Sat 10 am to 4 pm', 'Greenhouse Lane Market', 'Bring a cutting, take a cutting'],
      cta: 'See the stalls',
      art: 'blobs',
      seed: 9,
    },
    PAL.sage,
  ],
  [
    {
      slug: 'book-festival',
      day: '03',
      month: 'Sep',
      title: ['The Little', 'Book Festival'],
      kicker: 'Readings and signings',
      details: ['Three days, forty authors', 'Old Library Gardens', 'Children’s corner on Sunday'],
      cta: 'View the programme',
      art: 'halftone',
      seed: 2,
    },
    PAL.blush,
  ],
  [
    {
      slug: 'rooftop-cinema',
      day: '19',
      month: 'Jul',
      title: ['Rooftop', 'Cinema Club'],
      kicker: 'Summer screenings',
      details: [
        'Sunset screening · Blankets provided',
        'Level 9, Foundry Building',
        'Pay what you can',
      ],
      cta: 'Save your spot',
      art: 'geo',
      seed: 8,
    },
    PAL.sand,
  ],
];

const MAGS: ReadonlyArray<[CoverTopic, Scheme]> = [
  [
    {
      slug: 'meridian',
      masthead: 'Meridian',
      issue: 'Travel · Issue 24',
      feature: ['THE SLOW', 'ROAD EAST'],
      lines: [
        'Eleven villages, one train line',
        'A field guide to quiet cities',
        'Where to eat when you land',
      ],
      art: 'dunes',
      seed: 5,
    },
    PAL.ember,
  ],
  [
    {
      slug: 'halcyon',
      masthead: 'Halcyon',
      issue: 'Wellbeing · Issue 09',
      feature: ['THE ART OF', 'ENOUGH'],
      lines: [
        'Sleep, rebuilt from scratch',
        'Why walking beats the gym',
        'Ten small rituals that stick',
      ],
      art: 'aurora',
      seed: 8,
    },
    PAL.violetNoir,
  ],
  [
    {
      slug: 'volt',
      masthead: 'Volt',
      issue: 'Technology · Issue 51',
      feature: ['AFTER', 'THE CHIP'],
      lines: [
        'Inside the quiet hardware boom',
        'Batteries that last a decade',
        'The five-year gadget',
      ],
      art: 'synth',
      seed: 3,
    },
    PAL.midnight,
  ],
  [
    {
      slug: 'terra',
      masthead: 'Terra',
      issue: 'Earth · Issue 17',
      feature: ['THE LIVING', 'FOREST'],
      lines: [
        'Rewilding, one hedgerow at a time',
        'A year of zero-waste cooking',
        'The new rules of repair',
      ],
      art: 'forest',
      seed: 9,
    },
    PAL.pine,
  ],
  [
    {
      slug: 'salon',
      masthead: 'Salon',
      issue: 'Culture · Issue 33',
      feature: ['NIGHTS', 'OF LIGHT'],
      lines: [
        'The painters changing the city',
        'Why vinyl keeps coming back',
        'Five small theatres to know',
      ],
      art: 'bokeh',
      seed: 6,
    },
    PAL.crimson,
  ],
];

const STORIES: ReadonlyArray<[StoryTopic, Scheme]> = [
  [
    {
      slug: 'autumn-drop',
      badge: 'New drop',
      title: ['THE AUTUMN', 'COLLECTION'],
      sub: 'Small batch. Ships worldwide.',
      cta: 'Shop the drop',
      handle: '@yourstudio',
      art: 'dunes',
      seed: 11,
    },
    PAL.ember,
  ],
  [
    {
      slug: 'rooftop-live',
      badge: 'Live',
      title: ['LIVE FROM', 'THE ROOFTOP'],
      sub: 'Friday, 8 pm. Bring a friend.',
      cta: 'Set a reminder',
      handle: '@yourstudio',
      art: 'city',
      seed: 12,
    },
    PAL.crimson,
  ],
  [
    {
      slug: 'harvest-stew',
      badge: 'Recipe',
      title: ['ONE-POT', 'HARVEST', 'STEW'],
      sub: 'Forty minutes, one pan, no fuss.',
      cta: 'Get the recipe',
      handle: '@yourkitchen',
      art: 'peaks',
      seed: 13,
    },
    PAL.tealNight,
  ],
  [
    {
      slug: 'podcast-42',
      badge: 'Episode 42',
      title: ['THE LONG', 'GAME'],
      sub: 'Patience, compounding and craft.',
      cta: 'Listen now',
      handle: '@yourpodcast',
      art: 'aurora',
      seed: 14,
    },
    PAL.violetNoir,
  ],
  [
    {
      slug: 'weekend-sale',
      badge: 'This weekend',
      title: ['WEEKEND', 'SALE'],
      sub: 'Twenty percent off everything.',
      cta: 'Browse the sale',
      handle: '@yourshop',
      art: 'bokeh',
      seed: 15,
    },
    PAL.plum,
  ],
  [
    {
      slug: 'breathe-again',
      badge: 'Mindful',
      title: ['BREATHE.', 'BEGIN', 'AGAIN.'],
      sub: 'A five-minute reset for busy days.',
      cta: 'Start now',
      handle: '@yourstudio',
      art: 'forest',
      seed: 16,
    },
    PAL.pine,
  ],
];

const POSTS: ReadonlyArray<[PostTopic, 0 | 1 | 2, Scheme]> = [
  [
    {
      slug: 'studio-open',
      kicker: 'Now open',
      title: ['STUDIO', 'OPEN DAY'],
      body: 'Come and see how it is made.\nSaturday, 11 am to 4 pm.',
      badge: ['FREE', 'ENTRY'],
      art: 'blobs',
      seed: 21,
    },
    0,
    PAL.candy,
  ],
  [
    {
      slug: 'quiet-hours',
      kicker: 'New release',
      title: ['THE QUIET', 'HOURS'],
      body: 'Our new single, out Friday.',
      badge: ['OUT', 'FRI'],
      art: 'aurora',
      seed: 22,
    },
    1,
    PAL.midnight,
  ],
  [
    {
      slug: 'trail-notes',
      kicker: 'Field notes',
      title: ['TRAIL', 'NOTES'],
      body: 'Twelve routes, mapped and walked.',
      art: 'peaks',
      seed: 23,
    },
    2,
    PAL.sage,
  ],
  [
    {
      slug: 'launch-day',
      kicker: 'Launch day',
      title: ['WE ARE', 'LIVE'],
      body: 'Version 2 is here. Say hello.',
      badge: ['V2'],
      art: 'synth',
      seed: 24,
    },
    1,
    PAL.graphite,
  ],
  [
    {
      slug: 'ceramics-sale',
      kicker: 'Small shop',
      title: ['SPRING', 'CERAMICS'],
      body: 'Hand-thrown. One of each.',
      badge: ['NEW'],
      art: 'geo',
      seed: 25,
    },
    0,
    PAL.paper,
  ],
  [
    {
      slug: 'night-market',
      kicker: 'This weekend',
      title: ['NIGHT', 'MARKET'],
      body: 'Food, music and lanterns.',
      art: 'bokeh',
      seed: 26,
    },
    2,
    PAL.ocean,
  ],
];

const THUMBS: ReadonlyArray<[ThumbTopic, 0 | 1, Scheme]> = [
  [
    {
      slug: 'learn-fast',
      tag: 'Tutorial',
      lines: ['LEARN', 'ANYTHING', 'FASTER'],
      stamp: '10:24',
      art: 'synth',
      seed: 31,
    },
    0,
    PAL.violetNoir,
  ],
  [
    {
      slug: 'i-built-this',
      tag: 'Build log',
      lines: ['I BUILT', 'A ROBOT'],
      stamp: 'DAY 7',
      art: 'city',
      seed: 32,
    },
    1,
    PAL.crimson,
  ],
  [
    {
      slug: 'travel-vlog',
      tag: 'Vlog',
      lines: ['ONE WEEK', 'IN THE', 'MOUNTAINS'],
      stamp: '4K',
      art: 'peaks',
      seed: 33,
    },
    0,
    PAL.midnight,
  ],
  [
    {
      slug: 'cook-along',
      tag: 'Cook-along',
      lines: ['DINNER IN', '15 MINUTES'],
      stamp: 'EASY',
      art: 'dunes',
      seed: 34,
    },
    1,
    PAL.ember,
  ],
  [
    {
      slug: 'review-day',
      tag: 'Review',
      lines: ['WORTH', 'THE HYPE?'],
      stamp: '8/10',
      art: 'aurora',
      seed: 35,
    },
    0,
    PAL.tealNight,
  ],
];

const BDAYS: ReadonlyArray<[BirthdayTopic, Scheme]> = [
  [
    {
      slug: 'amara-25',
      headline: ['HAPPY', 'BIRTHDAY'],
      name: 'Amara',
      age: '25',
      captions: ['Beach weekend', 'First hike', 'Cake day', 'Road trip', 'The crew'],
      arts: ['dunes', 'peaks', 'bokeh', 'blobs', 'forest'],
      seed: 41,
    },
    PAL.plum,
  ],
  [
    {
      slug: 'leo-30',
      headline: ['CHEERS TO', 'THIRTY'],
      name: 'Leo',
      age: '30',
      captions: ['Night out', 'Big game', 'Surprise', 'Summer', 'Family'],
      arts: ['city', 'synth', 'bokeh', 'geo', 'aurora'],
      seed: 42,
    },
    PAL.ocean,
  ],
  [
    {
      slug: 'nia-18',
      headline: ['EIGHTEEN', 'AND BRIGHT'],
      name: 'Nia',
      age: '18',
      captions: ['Prom night', 'Best friends', 'Garden', 'Birthday brunch', 'New chapter'],
      arts: ['blobs', 'dunes', 'halftone', 'geo', 'peaks'],
      seed: 43,
    },
    PAL.candy,
  ],
  [
    {
      slug: 'grandma-80',
      headline: ['EIGHTY', 'YEARS YOUNG'],
      name: 'Grandma Rosa',
      age: '80',
      captions: ['The garden', 'Sunday lunch', 'Her kitchen', 'Wedding day', 'The family'],
      arts: ['forest', 'dunes', 'blobs', 'peaks', 'geo'],
      seed: 44,
    },
    PAL.terracotta,
  ],
  [
    {
      slug: 'kai-1',
      headline: ['ONE', 'WHOLE YEAR'],
      name: 'Kai',
      age: '1',
      captions: ['First steps', 'Cake smash', 'Bath time', 'Park day', 'Family'],
      arts: ['blobs', 'bokeh', 'dunes', 'geo', 'halftone'],
      seed: 45,
    },
    PAL.mint,
  ],
];

const INVITES: ReadonlyArray<[InviteTopic, Scheme]> = [
  [
    {
      slug: 'wedding-ana-ravi',
      lead: 'Together with their families',
      names: ['Ana', '& Ravi'],
      line: 'invite you to celebrate their wedding',
      date: ['Saturday, 12 April 2028', 'Four o’clock in the afternoon'],
      place: ['The Glasshouse Gardens', 'Riverside Road'],
      rsvp: 'RSVP by 1 March',
      art: 'blobs',
      seed: 51,
    },
    PAL.blush,
  ],
  [
    {
      slug: 'baby-shower',
      lead: 'You are invited to',
      names: ['Baby', 'Shower'],
      line: 'in honour of Mei and Daniel',
      date: ['Sunday, 7 June', 'Two o’clock'],
      place: ['The Orchard Room', '14 Hillcrest Lane'],
      rsvp: 'Kindly reply',
      art: 'dunes',
      seed: 52,
    },
    PAL.mint,
  ],
  [
    {
      slug: 'housewarming',
      lead: 'Come over for a',
      names: ['House', 'Warming'],
      line: 'we finally have a sofa',
      date: ['Friday, 21 November', 'From seven in the evening'],
      place: ['Flat 6, Maple Court'],
      rsvp: 'Bring a plant',
      art: 'geo',
      seed: 53,
    },
    PAL.sky,
  ],
  [
    {
      slug: 'graduation-party',
      lead: 'Celebrate with',
      names: ['Priya’s', 'Graduation'],
      line: 'she did it',
      date: ['Saturday, 28 June', 'Five o’clock'],
      place: ['The Terrace Café'],
      rsvp: 'Say you are coming',
      art: 'aurora',
      seed: 54,
    },
    PAL.violetNoir,
  ],
  [
    {
      slug: 'anniversary-dinner',
      lead: 'An evening for',
      names: ['Twenty-five', 'Years'],
      line: 'Marta and Joseph',
      date: ['Friday, 3 October', 'Seven thirty'],
      place: ['Casa Lucia', 'Old Town Square'],
      rsvp: 'Reply by 20 Sept',
      art: 'bokeh',
      seed: 55,
    },
    PAL.crimson,
  ],
];

const MOODS: ReadonlyArray<[MoodTopicRich, Scheme]> = [
  [
    {
      slug: 'slow-mornings',
      title: 'Slow Mornings',
      words: 'warm light · linen · steam',
      quote: ['Make the', 'ordinary', 'feel golden.'],
      chips: ['#e9c46a', '#f4a261', '#264653', '#f1e3d3'],
      arts: ['dunes', 'blobs', 'peaks', 'halftone'],
      seed: 61,
    },
    PAL.ember,
  ],
  [
    {
      slug: 'night-signal',
      title: 'Night Signal',
      words: 'neon · rain · glass',
      quote: ['Stay up', 'a little', 'later.'],
      chips: ['#7c3aed', '#22d3ee', '#0b1020', '#f472b6'],
      arts: ['city', 'synth', 'bokeh', 'aurora'],
      seed: 62,
    },
    PAL.violetNoir,
  ],
  [
    {
      slug: 'quiet-forest',
      title: 'Quiet Forest',
      words: 'moss · mist · stone',
      quote: ['Listen', 'before you', 'speak.'],
      chips: ['#2f7d5b', '#a7c4a0', '#14261c', '#e8efe4'],
      arts: ['forest', 'peaks', 'blobs', 'contour'],
      seed: 63,
    },
    PAL.sage,
  ],
  [
    {
      slug: 'paper-poster',
      title: 'Paper & Ink',
      words: 'print · grain · bold',
      quote: ['Less,', 'but make', 'it loud.'],
      chips: ['#e11d48', '#111214', '#f2f2ee', '#1d4ed8'],
      arts: ['geo', 'halftone', 'blobs', 'geo'],
      seed: 64,
    },
    PAL.paper,
  ],
  [
    {
      slug: 'coast-edit',
      title: 'Coast Edit',
      words: 'salt · sand · sky',
      quote: ['Follow', 'the light', 'home.'],
      chips: ['#0ea5e9', '#f59e0b', '#fde68a', '#0f766e'],
      arts: ['dunes', 'aurora', 'blobs', 'peaks'],
      seed: 65,
    },
    PAL.sky,
  ],
];

const RESUMES: ReadonlyArray<[ResumeTopic, Scheme]> = [
  [
    {
      slug: 'product-designer',
      name: 'Maya Okonkwo',
      role: 'Product designer',
      profile:
        'Designer with seven years shipping calm,\nuseful software. I like messy problems\nand clear interfaces.',
      contact: ['maya@example.com', '+00 000 000 000', 'Lisbon, Portugal', 'mayaokonkwo.example'],
      skills: [
        ['Interaction design', 0.95],
        ['Prototyping', 0.85],
        ['User research', 0.8],
        ['Design systems', 0.9],
      ],
      jobs: [
        {
          when: '2022 – now',
          title: 'Lead product designer',
          where: 'Harbor Labs',
          points: [
            'Led the redesign of the booking flow',
            'Grew weekly active users by 31%',
            'Built the team’s design system',
          ],
        },
        {
          when: '2019 – 2022',
          title: 'Product designer',
          where: 'Northfield Studio',
          points: ['Shipped nine client products', 'Ran research with 60+ participants'],
        },
      ],
      study: ['BA Interaction Design', 'University of the Arts · 2018'],
      art: 'blobs',
      seed: 71,
    },
    PAL.paper,
  ],
  [
    {
      slug: 'data-analyst',
      name: 'Jonas Albrecht',
      role: 'Data analyst',
      profile:
        'Analyst who turns tangled data into\ndecisions. Comfortable in SQL, Python\nand in front of a room.',
      contact: ['jonas@example.com', '+00 000 000 000', 'Berlin, Germany', 'jonasalbrecht.example'],
      skills: [
        ['SQL', 0.95],
        ['Python', 0.85],
        ['Dashboards', 0.9],
        ['Statistics', 0.8],
      ],
      jobs: [
        {
          when: '2021 – now',
          title: 'Senior analyst',
          where: 'Kestrel Retail',
          points: [
            'Cut reporting time from days to minutes',
            'Forecast model within 4% of actuals',
            'Mentored three junior analysts',
          ],
        },
        {
          when: '2018 – 2021',
          title: 'Analyst',
          where: 'Brightwater Energy',
          points: ['Built the first self-serve dashboards', 'Saved 12% on procurement'],
        },
      ],
      study: ['MSc Statistics', 'Technical University · 2018'],
      art: 'geo',
      seed: 72,
    },
    PAL.sky,
  ],
  [
    {
      slug: 'full-stack',
      name: 'Sana Iyer',
      role: 'Full-stack engineer',
      profile:
        'Engineer who enjoys small, sturdy\nsystems. TypeScript, Postgres and a\nlove of good error messages.',
      contact: ['sana@example.com', '+00 000 000 000', 'Toronto, Canada', 'sana.example.dev'],
      skills: [
        ['TypeScript', 0.95],
        ['React', 0.9],
        ['Postgres', 0.85],
        ['Testing', 0.9],
      ],
      jobs: [
        {
          when: '2022 – now',
          title: 'Senior engineer',
          where: 'Lattice Cloud',
          points: [
            'Moved the API to a typed contract',
            'Halved p95 latency',
            'On-call lead for the platform team',
          ],
        },
        {
          when: '2019 – 2022',
          title: 'Software engineer',
          where: 'Fernwood Health',
          points: ['Built the scheduling product', 'Introduced contract testing'],
        },
      ],
      study: ['BSc Computer Science', 'University of Waterloo · 2019'],
      art: 'aurora',
      seed: 73,
    },
    PAL.mint,
  ],
  [
    {
      slug: 'marketing-lead',
      name: 'Elena Marchetti',
      role: 'Marketing lead',
      profile:
        'Marketer who writes plainly and\nmeasures honestly. Brand, growth and\nthe craft of a good launch.',
      contact: ['elena@example.com', '+00 000 000 000', 'Milan, Italy', 'elenamarchetti.example'],
      skills: [
        ['Brand strategy', 0.95],
        ['Content', 0.9],
        ['Paid growth', 0.8],
        ['Analytics', 0.85],
      ],
      jobs: [
        {
          when: '2021 – now',
          title: 'Head of marketing',
          where: 'Olive & Oak',
          points: [
            'Tripled organic traffic in 18 months',
            'Launched three product lines',
            'Built a team of eight',
          ],
        },
        {
          when: '2017 – 2021',
          title: 'Marketing manager',
          where: 'Studio Vento',
          points: ['Ran 40+ campaigns', 'Cut acquisition cost by 28%'],
        },
      ],
      study: ['BA Communication', 'Bocconi University · 2017'],
      art: 'dunes',
      seed: 74,
    },
    PAL.blush,
  ],
];

const PORTFOLIOS: ReadonlyArray<[PortfolioTopic, Scheme]> = [
  [
    {
      slug: 'illustrator',
      title: ['SELECTED', 'WORK'],
      who: 'Iris Valdez',
      field: 'Illustration',
      year: '2028',
      arts: ['blobs', 'geo', 'dunes'],
      seed: 81,
    },
    PAL.paper,
  ],
  [
    {
      slug: 'photographer',
      title: ['LIGHT &', 'LANDSCAPE'],
      who: 'Tomas Reuter',
      field: 'Photography',
      year: '2028',
      arts: ['peaks', 'aurora', 'forest'],
      seed: 82,
    },
    PAL.graphite,
  ],
  [
    {
      slug: 'architect',
      title: ['SPACES', 'IN SECTION'],
      who: 'Naomi Adeyemi',
      field: 'Architecture',
      year: '2028',
      arts: ['geo', 'contour', 'halftone'],
      seed: 83,
    },
    PAL.sand,
  ],
  [
    {
      slug: 'ux-designer',
      title: ['DESIGN', 'CASE STUDIES'],
      who: 'Arjun Mehta',
      field: 'UX design',
      year: '2028',
      arts: ['synth', 'bokeh', 'city'],
      seed: 84,
    },
    PAL.midnight,
  ],
];

const ALBUMS: ReadonlyArray<[AlbumTopic, Scheme]> = [
  [
    {
      slug: 'slow-light',
      title: ['SLOW', 'LIGHT'],
      artist: 'The Quiet Hours',
      tracks: ['Morning Static', 'Glass Rooms', 'Paper Sun', 'Low Tide', 'Afterglow', 'Go Easy'],
      date: 'Friday 14 November',
      art: 'dunes',
      seed: 91,
    },
    PAL.ember,
  ],
  [
    {
      slug: 'night-frequency-lp',
      title: ['NIGHT', 'SHIFT'],
      artist: 'Halloway & Pike',
      tracks: ['Neon Lungs', 'Transit', 'Back Alley', 'Signal', 'Red Line', 'Daybreak'],
      date: 'Friday 5 December',
      art: 'synth',
      seed: 92,
    },
    PAL.violetNoir,
  ],
  [
    {
      slug: 'field-recordings',
      title: ['FIELD', 'RECORDINGS'],
      artist: 'Mina Aoyama',
      tracks: ['Orchard', 'Rain on Tin', 'Footpath', 'Heron', 'Bells', 'Dusk'],
      date: 'Friday 20 March',
      art: 'forest',
      seed: 93,
    },
    PAL.pine,
  ],
  [
    {
      slug: 'paper-planets',
      title: ['PAPER', 'PLANETS'],
      artist: 'Odd Socks',
      tracks: ['Orbit', 'Cardboard Moon', 'Staple', 'Glue', 'Comet', 'Recycle'],
      date: 'Friday 2 May',
      art: 'geo',
      seed: 94,
    },
    PAL.candy,
  ],
];

const DECKS: readonly DeckPlan[] = [
  {
    slug: 'startup-pitch',
    title: 'Lumen — seed pitch',
    blurb: 'A six-slide seed pitch with a hero cover, problem statement, numbers and a roadmap.',
    scheme: PAL.violetNoir,
    art: 'aurora',
    seed: 101,
    cover: {
      kicker: 'Seed round',
      title: ['LUMEN'],
      sub: 'Calm, shared lighting for every home.',
      meta: 'Founders’ pitch · Spring 2028',
    },
    statement: {
      kicker: 'The problem',
      title: ['HOMES ARE LIT', 'FOR ONE PERSON.'],
      body: 'Shared rooms are lit for whoever flips the switch first. Everyone else adapts, squints or leaves.',
    },
    split: {
      kicker: 'The solution',
      title: 'Light that follows the room',
      points: [
        'Sensors tune warmth and brightness to what people are doing',
        'One app, no hub, no wiring',
        'Works with the lamps you already own',
      ],
      art: 'dunes',
    },
    stats: {
      kicker: 'Traction',
      title: 'Early numbers that matter',
      items: [
        ['4,200', 'homes on the waitlist'],
        ['38%', 'week-four retention'],
        ['9', 'retail partners signed'],
      ],
      bars: [0.2, 0.3, 0.42, 0.55, 0.7, 0.95],
    },
    timeline: {
      kicker: 'Roadmap',
      title: 'The next eighteen months',
      steps: [
        ['Q1', 'Private beta in 300 homes'],
        ['Q2', 'Public launch'],
        ['Q3', 'Retail pilots'],
        ['Q4', 'Second product line'],
        ['Q1 +1', 'Europe launch'],
      ],
    },
    close: {
      title: ['LET’S LIGHT', 'IT UP.'],
      sub: 'We are raising a $2M seed round.',
      contact: 'hello@lumen.example',
    },
  },
  {
    slug: 'research-talk',
    title: 'Coastal erosion — research talk',
    blurb: 'A conference-style research talk with a clear question, evidence and next steps.',
    scheme: PAL.sage,
    art: 'peaks',
    seed: 111,
    cover: {
      kicker: 'Research talk',
      title: ['SHIFTING', 'SHORELINES'],
      sub: 'Mapping erosion with open satellite data.',
      meta: 'Department of Earth Sciences · Autumn seminar',
    },
    statement: {
      kicker: 'The question',
      title: ['HOW FAST IS', 'THE COAST MOVING?'],
      body: 'Surveys are sparse and expensive. Can freely available imagery give us a decade of reliable shoreline change?',
    },
    split: {
      kicker: 'Method',
      title: 'From pixels to shorelines',
      points: [
        'Collect twelve years of imagery for forty sites',
        'Detect the waterline automatically',
        'Check every result against field surveys',
      ],
      art: 'contour',
    },
    stats: {
      kicker: 'Findings',
      title: 'What the data shows',
      items: [
        ['1.4 m', 'average yearly retreat'],
        ['72%', 'of sites eroding'],
        ['±0.6 m', 'accuracy vs surveys'],
      ],
      bars: [0.25, 0.35, 0.3, 0.55, 0.65, 0.85],
    },
    timeline: {
      kicker: 'Next steps',
      title: 'Where this goes next',
      steps: [
        ['Now', 'Publish the dataset'],
        ['Spring', 'Add storm-surge data'],
        ['Summer', 'Field validation'],
        ['Autumn', 'Open the tool to councils'],
      ],
    },
    close: {
      title: ['THANK YOU', 'QUESTIONS?'],
      sub: 'Data and code are open.',
      contact: 'shorelines.example/data',
    },
  },
  {
    slug: 'studio-portfolio',
    title: 'Northlight studio — portfolio deck',
    blurb: 'A design studio portfolio deck: positioning, approach, results and process.',
    scheme: PAL.graphite,
    art: 'synth',
    seed: 121,
    cover: {
      kicker: 'Studio portfolio',
      title: ['NORTHLIGHT', 'STUDIO'],
      sub: 'Brand and product design for ambitious teams.',
      meta: 'Selected work 2026 – 2028',
    },
    statement: {
      kicker: 'Our belief',
      title: ['DESIGN IS HOW', 'IT WORKS.'],
      body: 'We make products that feel obvious. That takes research, restraint and many small decisions made well.',
    },
    split: {
      kicker: 'Approach',
      title: 'Three steps, no theatre',
      points: [
        'Listen: two weeks with your customers',
        'Shape: working prototypes, not decks',
        'Ship: design and engineering side by side',
      ],
      art: 'geo',
    },
    stats: {
      kicker: 'Results',
      title: 'What clients see',
      items: [
        ['+46%', 'conversion on new onboarding'],
        ['2.1×', 'faster design-to-build'],
        ['31', 'products launched'],
      ],
      bars: [0.3, 0.45, 0.4, 0.6, 0.78, 0.92],
    },
    timeline: {
      kicker: 'Process',
      title: 'A typical twelve weeks',
      steps: [
        ['Wk 1–2', 'Discovery'],
        ['Wk 3–5', 'Concepts'],
        ['Wk 6–9', 'Prototype and test'],
        ['Wk 10–12', 'Build and launch'],
      ],
    },
    close: {
      title: ['LET’S MAKE', 'SOMETHING.'],
      sub: 'Booking projects from January.',
      contact: 'studio@northlight.example',
    },
  },
  {
    slug: 'volcano-lesson',
    title: 'How volcanoes work — lesson',
    blurb:
      'A classroom lesson with a hook, explanation, key facts and a timeline of famous eruptions.',
    scheme: PAL.sky,
    art: 'rays',
    seed: 131,
    cover: {
      kicker: 'Earth science',
      title: ['HOW', 'VOLCANOES', 'WORK'],
      sub: 'A forty-minute lesson for ages 11 to 14.',
      meta: 'Unit 4 · Restless planet',
    },
    statement: {
      kicker: 'Hook',
      title: ['WHAT HAPPENS WHEN', 'THE EARTH BREATHES OUT?'],
      body: 'Around fifty volcanoes erupt every year. Why do they exist, and where will the next one wake?',
    },
    split: {
      kicker: 'Explain',
      title: 'Inside a volcano',
      points: [
        'Magma rises through cracks in the crust',
        'Pressure builds as gas expands',
        'Lava, ash and gas escape at the vent',
      ],
      art: 'dunes',
    },
    stats: {
      kicker: 'Key facts',
      title: 'Volcanoes in numbers',
      items: [
        ['1,350', 'potentially active volcanoes'],
        ['75%', 'sit on the Ring of Fire'],
        ['1,200 °C', 'typical lava temperature'],
      ],
      bars: [0.9, 0.7, 0.55, 0.4, 0.3, 0.2],
    },
    timeline: {
      kicker: 'History',
      title: 'Eruptions that changed the world',
      steps: [
        ['79 CE', 'Vesuvius buries Pompeii'],
        ['1815', 'Tambora cools the planet'],
        ['1883', 'Krakatoa is heard 4,800 km away'],
        ['1980', 'Mount St Helens erupts'],
      ],
    },
    close: {
      title: ['WHAT DID', 'YOU NOTICE?'],
      sub: 'Exit ticket: name one warning sign.',
      contact: 'Next lesson: earthquakes',
    },
  },
];

const MINDS: readonly MindMapPlan[] = [
  {
    slug: 'app-launch',
    centre: ['Launch the', 'mobile app'],
    branches: [
      { name: 'Product', leaves: ['Core features', 'Onboarding flow', 'Accessibility'] },
      { name: 'Marketing', leaves: ['Landing page', 'Launch video', 'Press kit'] },
      { name: 'Engineering', leaves: ['Release pipeline', 'Crash reporting', 'Load testing'] },
      { name: 'Support', leaves: ['Help centre', 'In-app feedback', 'Response times'] },
      { name: 'Growth', leaves: ['Referral loop', 'App store pages', 'Analytics'] },
    ],
  },
  {
    slug: 'research-paper',
    centre: ['Write the', 'research paper'],
    branches: [
      { name: 'Question', leaves: ['Hypothesis', 'Scope', 'Prior work'] },
      { name: 'Method', leaves: ['Data sources', 'Experiments', 'Baselines'] },
      { name: 'Results', leaves: ['Main table', 'Ablations', 'Failure cases'] },
      { name: 'Writing', leaves: ['Outline', 'Figures', 'Abstract'] },
      { name: 'Submission', leaves: ['Venue and dates', 'Reviewers', 'Rebuttal plan'] },
    ],
  },
  {
    slug: 'trip-japan',
    centre: ['Ten days', 'in Japan'],
    branches: [
      { name: 'Cities', leaves: ['Tokyo', 'Kyoto', 'Osaka'] },
      { name: 'Food', leaves: ['Ramen alleys', 'Market breakfast', 'Tea houses'] },
      { name: 'Travel', leaves: ['Rail pass', 'Airport transfers', 'Luggage'] },
      { name: 'Culture', leaves: ['Temples', 'Museums', 'Festival dates'] },
      { name: 'Budget', leaves: ['Stays', 'Daily spend', 'Spare fund'] },
      { name: 'Packing', leaves: ['Weather layers', 'Adapters', 'Walking shoes'] },
    ],
  },
  {
    slug: 'brand-strategy',
    centre: ['Brand', 'strategy'],
    branches: [
      { name: 'Purpose', leaves: ['Mission', 'Values', 'Promise'] },
      { name: 'Audience', leaves: ['Segments', 'Needs', 'Channels'] },
      { name: 'Voice', leaves: ['Tone', 'Vocabulary', 'Do and do not'] },
      { name: 'Visual', leaves: ['Logo', 'Colour', 'Type'] },
    ],
  },
];

const ROADMAPS: readonly RoadmapPlan[] = [
  {
    slug: 'product-2028',
    title: 'Product roadmap 2028',
    periods: ['Q1', 'Q2', 'Q3', 'Q4'],
    rows: [
      { label: 'Platform', start: 0, span: 2, text: 'API v2 and webhooks' },
      { label: 'Mobile', start: 1, span: 2, text: 'iOS and Android apps' },
      { label: 'Insights', start: 2, span: 2, text: 'Dashboards and exports' },
      { label: 'Growth', start: 0, span: 4, text: 'Partnerships and referral programme' },
    ],
    milestones: [
      { at: 0.9, label: 'Beta' },
      { at: 2.1, label: 'Public launch' },
      { at: 3.6, label: 'Year review' },
    ],
  },
  {
    slug: 'research-plan',
    title: 'Research programme',
    periods: ['Term 1', 'Term 2', 'Term 3'],
    rows: [
      { label: 'Literature', start: 0, span: 1, text: 'Review and gap analysis' },
      { label: 'Data', start: 0, span: 2, text: 'Collect and clean' },
      { label: 'Experiments', start: 1, span: 2, text: 'Run and compare' },
      { label: 'Writing', start: 2, span: 1, text: 'Thesis and papers' },
    ],
    milestones: [
      { at: 0.9, label: 'Proposal' },
      { at: 1.9, label: 'Interim report' },
      { at: 2.8, label: 'Defence' },
    ],
  },
  {
    slug: 'event-plan',
    title: 'Conference plan',
    periods: ['Jan', 'Feb', 'Mar', 'Apr', 'May'],
    rows: [
      { label: 'Venue', start: 0, span: 2, text: 'Shortlist and book' },
      { label: 'Speakers', start: 0, span: 3, text: 'Invite and confirm' },
      { label: 'Tickets', start: 2, span: 3, text: 'Open sales and promote' },
      { label: 'Logistics', start: 3, span: 2, text: 'Catering, AV, signage' },
    ],
    milestones: [
      { at: 1.9, label: 'Programme live' },
      { at: 4.8, label: 'Event day' },
    ],
  },
];

const KANBANS: readonly KanbanPlan[] = [
  {
    slug: 'sprint-board',
    title: 'Sprint 14',
    columns: [
      {
        name: 'Backlog',
        cards: [
          { text: 'Offline mode for notes', tag: 'Feature' },
          { text: 'Audit colour contrast', tag: 'Design' },
        ],
      },
      {
        name: 'In progress',
        cards: [
          { text: 'Rebuild the search index', tag: 'Backend' },
          { text: 'Onboarding checklist', tag: 'Frontend' },
        ],
      },
      { name: 'Review', cards: [{ text: 'Password reset emails', tag: 'Auth' }] },
      {
        name: 'Done',
        cards: [
          { text: 'Dark mode palette', tag: 'Design' },
          { text: 'Fix export crash', tag: 'Bug' },
        ],
      },
    ],
  },
  {
    slug: 'content-calendar',
    title: 'Content pipeline',
    columns: [
      {
        name: 'Ideas',
        cards: [
          { text: 'Behind the scenes video', tag: 'Video' },
          { text: 'Customer story: bakery', tag: 'Story' },
        ],
      },
      { name: 'Drafting', cards: [{ text: 'How we price things', tag: 'Blog' }] },
      {
        name: 'Scheduled',
        cards: [
          { text: 'Spring launch email', tag: 'Email' },
          { text: 'Teaser carousel', tag: 'Social' },
        ],
      },
    ],
  },
  {
    slug: 'bug-triage',
    title: 'Bug triage',
    columns: [
      {
        name: 'New',
        cards: [
          { text: 'Crash when rotating a photo', tag: 'P1' },
          { text: 'Typo on the pricing page', tag: 'P3' },
        ],
      },
      { name: 'Investigating', cards: [{ text: 'Slow load on large boards', tag: 'P2' }] },
      { name: 'Fixing', cards: [{ text: 'Duplicate notifications', tag: 'P2' }] },
      { name: 'Verified', cards: [{ text: 'Login loop on Safari', tag: 'P1' }] },
    ],
  },
];

const JOURNEYS: readonly JourneyPlan[] = [
  {
    slug: 'online-order',
    title: 'Online ordering journey',
    stages: [
      {
        name: 'Discover',
        feel: 0.7,
        does: 'Sees a friend’s post and opens the shop',
        thinks: 'Looks lovely. What does it cost?',
      },
      {
        name: 'Choose',
        feel: 0.8,
        does: 'Compares three options and sizes',
        thinks: 'Which size is right for me?',
      },
      {
        name: 'Checkout',
        feel: 0.3,
        does: 'Fills in the address and payment form',
        thinks: 'Why so many fields?',
      },
      { name: 'Wait', feel: 0.5, does: 'Tracks the parcel', thinks: 'When will it arrive?' },
      {
        name: 'Unbox',
        feel: 0.95,
        does: 'Opens the package and shares a photo',
        thinks: 'Worth the wait.',
      },
    ],
  },
  {
    slug: 'clinic-visit',
    title: 'First clinic visit',
    stages: [
      {
        name: 'Book',
        feel: 0.6,
        does: 'Finds a slot online',
        thinks: 'Will they have my records?',
      },
      { name: 'Arrive', feel: 0.4, does: 'Checks in at the desk', thinks: 'Where do I wait?' },
      {
        name: 'Consult',
        feel: 0.8,
        does: 'Talks through symptoms',
        thinks: 'They actually listened.',
      },
      {
        name: 'Follow up',
        feel: 0.65,
        does: 'Gets a plan by message',
        thinks: 'Clear next steps.',
      },
    ],
  },
  {
    slug: 'student-onboarding',
    title: 'New student onboarding',
    stages: [
      { name: 'Apply', feel: 0.5, does: 'Submits documents', thinks: 'Did that upload work?' },
      {
        name: 'Welcome',
        feel: 0.85,
        does: 'Gets a friendly orientation',
        thinks: 'I belong here.',
      },
      {
        name: 'Enrol',
        feel: 0.25,
        does: 'Picks courses on a clunky portal',
        thinks: 'This is confusing.',
      },
      { name: 'First week', feel: 0.7, does: 'Meets classmates', thinks: 'I am making friends.' },
      { name: 'Settle', feel: 0.9, does: 'Joins a society', thinks: 'This is home.' },
    ],
  },
];

export function flagshipEntries(): FlagshipEntry[] {
  const out: FlagshipEntry[] = [];
  for (const [t, v, c] of CINE) {
    const r = cinePoster(t, v, c);
    out.push({
      collection: 'cinematic-poster',
      key: `fl-${t.slug}`,
      title: `${t.title.join(' ')} — film poster`,
      blurb: `A cinematic key-art poster for "${t.title.join(' ')}".`,
      shape: r.shape,
      tags: ['flagship', 'film', 'poster', 'cinematic', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.poster,
      objects: r.objects,
    });
  }
  for (const [t, c] of ARCH) {
    const r = archPoster(t, c);
    out.push({
      collection: 'event-poster',
      key: `fl-${t.slug}`,
      title: `${t.title.join(' ')} — event poster`,
      blurb: `An editorial event poster for the ${t.title.join(' ')}.`,
      shape: r.shape,
      tags: ['flagship', 'event', 'poster', 'editorial', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.poster,
      objects: r.objects,
    });
  }
  for (const [t, c] of MAGS) {
    const r = magazineCover(t, c);
    out.push({
      collection: 'magazine-cover',
      key: `fl-${t.slug}`,
      title: `${t.masthead} — magazine cover`,
      blurb: `A magazine cover for ${t.masthead}, ${t.issue.toLowerCase()}.`,
      shape: r.shape,
      tags: ['flagship', 'magazine', 'cover', 'editorial', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.mag,
      objects: r.objects,
    });
  }
  for (const [t, c] of STORIES) {
    const r = storyPost(t, c);
    out.push({
      collection: 'instagram-story',
      key: `fl-${t.slug}`,
      title: `${t.title.join(' ')} — story`,
      blurb: `A vertical story for "${t.title.join(' ')}".`,
      shape: r.shape,
      tags: ['flagship', 'story', 'social', 'vertical', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.story,
      objects: r.objects,
    });
  }
  for (const [t, v, c] of POSTS) {
    const r = squarePost(t, v, c);
    out.push({
      collection: 'instagram-post',
      key: `fl-${t.slug}`,
      title: `${t.title.join(' ')} — post`,
      blurb: `A square social post: ${t.kicker.toLowerCase()}.`,
      shape: r.shape,
      tags: ['flagship', 'post', 'social', 'square', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.post,
      objects: r.objects,
    });
  }
  for (const [t, v, c] of THUMBS) {
    const r = videoThumbnail(t, v, c);
    out.push({
      collection: 'video-thumbnail',
      key: `fl-${t.slug}`,
      title: `${t.lines.join(' ')} — thumbnail`,
      blurb: `A high-contrast video thumbnail: ${t.tag.toLowerCase()}.`,
      shape: r.shape,
      tags: ['flagship', 'video', 'thumbnail', 'youtube', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.yt,
      objects: r.objects,
    });
  }
  for (const [t, c] of BDAYS) {
    const r = birthdayCollage(t, c);
    out.push({
      collection: 'birthday-poster',
      key: `fl-${t.slug}`,
      title: `${t.headline.join(' ')} ${t.name} — photo collage`,
      blurb: `A birthday photo collage for ${t.name}.`,
      shape: r.shape,
      tags: ['flagship', 'birthday', 'collage', 'photos', 'celebration'],
      scheme: c,
      page: FLAGSHIP_PAGES.portrait,
      objects: r.objects,
    });
  }
  for (const [t, c] of INVITES) {
    const r = invitation(t, c);
    out.push({
      collection: 'invitation',
      key: `fl-${t.slug}`,
      title: `${t.names.join(' ')} — invitation`,
      blurb: `An invitation: ${t.line}.`,
      shape: r.shape,
      tags: ['flagship', 'invitation', 'party', 'event', t.art],
      scheme: c,
      page: FLAGSHIP_PAGES.invite,
      objects: r.objects,
    });
  }
  for (const [t, c] of MOODS) {
    const r = moodboardMosaic(t, c);
    out.push({
      collection: 'moodboard',
      key: `fl-${t.slug}`,
      title: `${t.title} — moodboard`,
      blurb: `A mosaic moodboard: ${t.words}.`,
      shape: r.shape,
      tags: ['flagship', 'moodboard', 'brand', 'inspiration', 'palette'],
      scheme: c,
      page: FLAGSHIP_PAGES.mood,
      objects: r.objects,
    });
  }
  for (const [t, c] of RESUMES) {
    const r = resumeSidebar(t, c);
    out.push({
      collection: 'resume',
      key: `fl-${t.slug}`,
      title: `${t.name} — ${t.role.toLowerCase()} résumé`,
      blurb: `A one-page résumé for a ${t.role.toLowerCase()}.`,
      shape: r.shape,
      tags: ['flagship', 'resume', 'cv', 'career', t.role.toLowerCase().split(' ')[0]!],
      scheme: c,
      page: FLAGSHIP_PAGES.a4,
      objects: r.objects,
    });
  }
  for (const [t, c] of PORTFOLIOS) {
    const r = portfolioCover(t, c);
    out.push({
      collection: 'portfolio-cover',
      key: `fl-${t.slug}`,
      title: `${t.field} portfolio cover`,
      blurb: `A portfolio cover for ${t.field.toLowerCase()}.`,
      shape: r.shape,
      tags: ['flagship', 'portfolio', 'cover', 'creative', t.field.toLowerCase().split(' ')[0]!],
      scheme: c,
      page: FLAGSHIP_PAGES.mood,
      objects: r.objects,
    });
  }
  for (const [t, c] of ALBUMS) {
    const r = albumPoster(t, c);
    out.push({
      collection: 'music-poster',
      key: `fl-${t.slug}`,
      title: `${t.title.join(' ')} — album poster`,
      blurb: `An album release poster for "${t.title.join(' ')}" by ${t.artist}.`,
      shape: r.shape,
      tags: ['flagship', 'music', 'album', 'poster', 'vinyl'],
      scheme: c,
      page: FLAGSHIP_PAGES.portrait,
      objects: r.objects,
    });
  }
  for (const d of DECKS) {
    out.push({
      collection:
        d.slug === 'research-talk'
          ? 'research-deck'
          : d.slug === 'volcano-lesson'
            ? 'lesson-deck'
            : d.slug === 'studio-portfolio'
              ? 'status-deck'
              : 'pitch-deck',
      key: `fl-${d.slug}`,
      title: d.title,
      blurb: d.blurb,
      shape:
        'six-slide deck with a picture cover, statement, split, numbers, timeline and closing slide',
      tags: ['flagship', 'presentation', 'deck', 'slides', d.slug.split('-')[0]!],
      scheme: d.scheme,
      page: FLAGSHIP_PAGES.slide,
      slides: buildDeck(d),
    });
  }
  for (const m of MINDS) {
    out.push({
      collection: 'mind-map',
      key: `fl-${m.slug}`,
      title: `${m.centre.join(' ')} — mind map`,
      blurb: `A radial mind map with ${m.branches.length} branches and ${m.branches.length * 3} ideas.`,
      shape: 'radial mind map with gradient branches and connected leaves',
      tags: ['flagship', 'mind map', 'brainstorm', 'planning', 'radial'],
      objects: mindMap(m),
    });
  }
  for (const r of ROADMAPS) {
    out.push({
      collection: 'project-roadmap',
      key: `fl-${r.slug}`,
      title: r.title,
      blurb: `A swim-lane roadmap across ${r.periods.length} periods with milestones.`,
      shape: 'timeline roadmap with gradient work bars and milestone markers',
      tags: ['flagship', 'roadmap', 'timeline', 'planning', 'milestones'],
      objects: roadmap(r),
    });
  }
  for (const k of KANBANS) {
    out.push({
      collection: 'kanban',
      key: `fl-${k.slug}`,
      title: `${k.title} — kanban board`,
      blurb: `A kanban board with ${k.columns.length} columns and tagged cards.`,
      shape: 'kanban board with gradient column headers and tagged cards',
      tags: ['flagship', 'kanban', 'board', 'agile', 'tasks'],
      objects: kanban(k),
    });
  }
  for (const j of JOURNEYS) {
    out.push({
      collection: 'user-journey',
      key: `fl-${j.slug}`,
      title: j.title,
      blurb: `A journey map across ${j.stages.length} stages with an emotion curve.`,
      shape: 'journey map with stage headers, an emotion curve and thinking cards',
      tags: ['flagship', 'journey', 'ux', 'research', 'emotion'],
      objects: journey(j),
    });
  }
  return out;
}
