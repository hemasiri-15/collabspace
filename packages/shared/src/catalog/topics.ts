/**
 * Authored copy for generated templates. Every list is hand-written so templates differ in what
 * they say, not only in colour. Placeholders ("Your name") are deliberate: these are starting
 * points, never real people, brands or copyrighted text.
 */

export interface ProjectTopic {
  slug: string;
  name: string;
  /** Short noun phrases: used as tasks, steps, milestones, cards and retro prompts. */
  items: readonly string[];
}

export const PROJECT_TOPICS: readonly ProjectTopic[] = [
  {
    slug: 'mobile-launch',
    name: 'Mobile app launch',
    items: [
      'App store listing',
      'Beta feedback round',
      'Crash-free rate target',
      'Onboarding flow',
      'Push notification plan',
      'Launch day support',
      'Press and community post',
      'Post-launch metrics review',
    ],
  },
  {
    slug: 'checkout-redesign',
    name: 'Checkout redesign',
    items: [
      'Funnel drop-off analysis',
      'Guest checkout option',
      'Address autofill',
      'Payment method ordering',
      'Error message rewrite',
      'Accessibility pass',
      'A/B test setup',
      'Rollout and rollback plan',
    ],
  },
  {
    slug: 'data-migration',
    name: 'Data platform migration',
    items: [
      'Inventory of source tables',
      'Schema mapping',
      'Dual-write period',
      'Backfill job',
      'Data quality checks',
      'Cutover rehearsal',
      'Old system read-only',
      'Decommission checklist',
    ],
  },
  {
    slug: 'customer-onboarding',
    name: 'Customer onboarding',
    items: [
      'Welcome email sequence',
      'Account setup checklist',
      'First-week check-in call',
      'Sample project',
      'Help centre articles',
      'Usage milestone nudges',
      'Feedback survey',
      'Handoff to success team',
    ],
  },
  {
    slug: 'marketing-campaign',
    name: 'Marketing campaign',
    items: [
      'Audience research',
      'Campaign message',
      'Landing page',
      'Email series',
      'Social content calendar',
      'Partner outreach',
      'Budget tracking',
      'Results report',
    ],
  },
  {
    slug: 'hackathon',
    name: 'Hackathon weekend',
    items: [
      'Theme and rules',
      'Team formation',
      'Mentor schedule',
      'Starter repositories',
      'Demo format',
      'Judging criteria',
      'Prizes and swag',
      'Wrap-up and follow-ups',
    ],
  },
  {
    slug: 'research-study',
    name: 'User research study',
    items: [
      'Research questions',
      'Participant screener',
      'Interview guide',
      'Pilot session',
      'Recruiting and scheduling',
      'Session notes',
      'Affinity clustering',
      'Findings readout',
    ],
  },
  {
    slug: 'website-relaunch',
    name: 'Website relaunch',
    items: [
      'Content audit',
      'Information architecture',
      'Design system tokens',
      'Page templates',
      'Redirect map',
      'Performance budget',
      'SEO checklist',
      'Go-live and monitoring',
    ],
  },
  {
    slug: 'support-operations',
    name: 'Support operations',
    items: [
      'Ticket triage rules',
      'Response time targets',
      'Macro library',
      'Escalation path',
      'Knowledge base gaps',
      'Weekly quality review',
      'On-call rota',
      'Customer satisfaction trend',
    ],
  },
  {
    slug: 'product-discovery',
    name: 'Product discovery',
    items: [
      'Opportunity statement',
      'Customer interviews',
      'Assumption mapping',
      'Prototype test',
      'Value and effort scoring',
      'Stakeholder review',
      'Decision log',
      'Delivery handoff',
    ],
  },
  {
    slug: 'security-review',
    name: 'Security review',
    items: [
      'Asset inventory',
      'Threat model',
      'Dependency audit',
      'Access review',
      'Secrets rotation',
      'Logging and alerts',
      'Incident drill',
      'Remediation tracker',
    ],
  },
  {
    slug: 'event-planning',
    name: 'Conference planning',
    items: [
      'Venue shortlist',
      'Call for speakers',
      'Sponsor packages',
      'Agenda draft',
      'Registration page',
      'Volunteer briefing',
      'Accessibility plan',
      'Attendee feedback',
    ],
  },
  {
    slug: 'hiring-pipeline',
    name: 'Hiring pipeline',
    items: [
      'Role scorecard',
      'Job post',
      'Sourcing plan',
      'Screening call',
      'Skills exercise',
      'Panel interview',
      'Reference checks',
      'Offer and onboarding',
    ],
  },
  {
    slug: 'content-calendar',
    name: 'Content calendar',
    items: [
      'Theme of the month',
      'Keyword research',
      'Draft and edit',
      'Design assets',
      'Review and approval',
      'Scheduling',
      'Distribution',
      'Performance recap',
    ],
  },
  {
    slug: 'open-source-release',
    name: 'Open source release',
    items: [
      'Changelog',
      'Breaking changes list',
      'Release candidate',
      'Documentation update',
      'Migration guide',
      'Package publish',
      'Announcement post',
      'Issue triage after release',
    ],
  },
  {
    slug: 'class-project',
    name: 'Class project',
    items: [
      'Topic proposal',
      'Literature notes',
      'Method outline',
      'Data collection',
      'First draft',
      'Peer review',
      'Presentation rehearsal',
      'Final submission',
    ],
  },
  {
    slug: 'sales-pipeline',
    name: 'Sales pipeline',
    items: [
      'Lead qualification',
      'Discovery call',
      'Tailored demo',
      'Proposal',
      'Security questionnaire',
      'Negotiation',
      'Contract signature',
      'Kickoff handover',
    ],
  },
  {
    slug: 'office-move',
    name: 'Office move',
    items: [
      'Floor plan',
      'Vendor quotes',
      'IT and network cutover',
      'Packing schedule',
      'Seating plan',
      'Move day roles',
      'Lease handover',
      'Settling-in survey',
    ],
  },
] as const;

/** Architecture topics: tiers of named components. */
export interface ArchTopic {
  slug: string;
  name: string;
  tiers: ReadonlyArray<{ name: string; parts: readonly string[] }>;
}

export const ARCH_TOPICS: readonly ArchTopic[] = [
  {
    slug: 'api-gateway',
    name: 'API gateway architecture',
    tiers: [
      { name: 'Clients', parts: ['Web app', 'Mobile app', 'Partner API'] },
      { name: 'Edge', parts: ['CDN', 'API gateway', 'Rate limiter'] },
      { name: 'Services', parts: ['Auth', 'Orders', 'Catalog', 'Billing'] },
      { name: 'Data', parts: ['SQL database', 'Cache', 'Object storage'] },
    ],
  },
  {
    slug: 'event-driven',
    name: 'Event-driven system',
    tiers: [
      { name: 'Producers', parts: ['Checkout', 'Inventory', 'Profile'] },
      { name: 'Broker', parts: ['Event bus', 'Dead-letter queue'] },
      { name: 'Consumers', parts: ['Email sender', 'Search indexer', 'Analytics'] },
      { name: 'Stores', parts: ['Event log', 'Read models'] },
    ],
  },
  {
    slug: 'data-pipeline',
    name: 'Data pipeline',
    tiers: [
      { name: 'Sources', parts: ['App database', 'Event stream', 'CSV drops'] },
      { name: 'Ingest', parts: ['Change capture', 'Batch loader'] },
      { name: 'Transform', parts: ['Cleaning', 'Joins', 'Metrics layer'] },
      { name: 'Serve', parts: ['Warehouse', 'Dashboards', 'ML features'] },
    ],
  },
  {
    slug: 'realtime-collab',
    name: 'Real-time collaboration stack',
    tiers: [
      { name: 'Browser', parts: ['Editor', 'Local document', 'Socket client'] },
      { name: 'Server', parts: ['Socket server', 'Room manager', 'Rate limits'] },
      { name: 'Persistence', parts: ['Snapshot writer', 'SQL database'] },
    ],
  },
  {
    slug: 'ml-serving',
    name: 'Machine learning serving',
    tiers: [
      { name: 'Training', parts: ['Dataset store', 'Training jobs', 'Experiment log'] },
      { name: 'Registry', parts: ['Model registry', 'Evaluation gate'] },
      { name: 'Serving', parts: ['Inference API', 'Batch scorer', 'Canary router'] },
      { name: 'Monitoring', parts: ['Drift checks', 'Latency alerts'] },
    ],
  },
  {
    slug: 'mobile-backend',
    name: 'Mobile backend',
    tiers: [
      { name: 'App', parts: ['Offline cache', 'Sync client', 'Push receiver'] },
      { name: 'Backend', parts: ['REST API', 'Sync service', 'Push service'] },
      { name: 'Storage', parts: ['User database', 'Media store'] },
    ],
  },
  {
    slug: 'multi-tenant-saas',
    name: 'Multi-tenant SaaS',
    tiers: [
      { name: 'Access', parts: ['Single sign-on', 'Tenant router', 'Audit log'] },
      { name: 'Application', parts: ['Web app', 'Workflow engine', 'Webhooks'] },
      { name: 'Isolation', parts: ['Per-tenant schema', 'Shared cache', 'Usage metering'] },
    ],
  },
  {
    slug: 'iot-telemetry',
    name: 'IoT telemetry',
    tiers: [
      { name: 'Devices', parts: ['Sensors', 'Gateway'] },
      { name: 'Ingest', parts: ['MQTT broker', 'Stream processor'] },
      { name: 'Storage', parts: ['Time-series store', 'Cold archive'] },
      { name: 'Insight', parts: ['Alert rules', 'Operations dashboard'] },
    ],
  },
] as const;

/** Events for posters, invitations and announcements. */
export interface EventTopic {
  slug: string;
  name: string;
  tagline: string;
  detail: string;
  where: string;
}

export const EVENT_TOPICS: readonly EventTopic[] = [
  {
    slug: 'open-mic',
    name: 'Open Mic Night',
    tagline: 'Songs, stories and surprises',
    detail: 'Doors 7 pm · Sign-up at the bar',
    where: 'The Corner Hall',
  },
  {
    slug: 'science-fair',
    name: 'Science Fair',
    tagline: 'Questions worth asking',
    detail: 'Saturday 10 am to 4 pm',
    where: 'City Library, main hall',
  },
  {
    slug: 'book-swap',
    name: 'Community Book Swap',
    tagline: 'Bring one, take one',
    detail: 'Sunday afternoon',
    where: 'Riverside Park pavilion',
  },
  {
    slug: 'hack-night',
    name: 'Hack Night',
    tagline: 'Build something small together',
    detail: 'Every second Thursday',
    where: 'Makerspace, room 4',
  },
  {
    slug: 'film-screening',
    name: 'Outdoor Film Screening',
    tagline: 'Bring a blanket',
    detail: 'Starts at sunset',
    where: 'North Lawn',
  },
  {
    slug: 'charity-run',
    name: 'Charity 5K Run',
    tagline: 'Every step counts',
    detail: 'Registration from 7 am',
    where: 'Harbour Promenade',
  },
  {
    slug: 'design-talk',
    name: 'Design Talks',
    tagline: 'Three speakers, one evening',
    detail: 'Thursday 6:30 pm',
    where: 'Studio Auditorium',
  },
  {
    slug: 'garden-day',
    name: 'Garden Open Day',
    tagline: 'Plants, tools and tea',
    detail: 'Saturday 11 am',
    where: 'Allotment gates',
  },
  {
    slug: 'bake-sale',
    name: 'Bake Sale',
    tagline: 'Sweet for a cause',
    detail: 'Friday after school',
    where: 'School entrance',
  },
  {
    slug: 'launch-party',
    name: 'Product Launch Party',
    tagline: 'Meet the team behind it',
    detail: 'Thursday 6 pm',
    where: 'Rooftop terrace',
  },
  {
    slug: 'career-fair',
    name: 'Career Fair',
    tagline: 'Meet teams that are hiring',
    detail: 'Wednesday 10 am to 3 pm',
    where: 'Campus Hall B',
  },
  {
    slug: 'yoga-morning',
    name: 'Sunrise Yoga',
    tagline: 'Start slowly',
    detail: 'Saturday 6:30 am',
    where: 'Beach car park',
  },
  {
    slug: 'game-jam',
    name: 'Weekend Game Jam',
    tagline: 'Make a game in 48 hours',
    detail: 'Friday 6 pm to Sunday 6 pm',
    where: 'Online and on site',
  },
  {
    slug: 'poetry-slam',
    name: 'Poetry Slam',
    tagline: 'Three minutes on the mic',
    detail: 'Doors 7:30 pm',
    where: 'Backroom Café',
  },
  {
    slug: 'repair-cafe',
    name: 'Repair Café',
    tagline: 'Fix it, do not bin it',
    detail: 'First Saturday monthly',
    where: 'Community Centre',
  },
  {
    slug: 'trivia',
    name: 'Trivia Night',
    tagline: 'Teams of up to six',
    detail: 'Tuesday 8 pm',
    where: 'The Anchor',
  },
] as const;

export interface TipTopic {
  slug: string;
  name: string;
  tips: readonly string[];
}

/** Short tips for social posts and flashcard-like content. */
export const TIP_TOPICS: readonly TipTopic[] = [
  {
    slug: 'focus',
    name: 'Focus tips',
    tips: [
      'Plan tomorrow tonight',
      'One tab, one task',
      'Silence one notification',
      'Work in 25 minute blocks',
      'Write the next action first',
    ],
  },
  {
    slug: 'remote-work',
    name: 'Remote work habits',
    tips: [
      'Start with a stand-up note',
      'Share progress in writing',
      'Block deep work time',
      'End the day with a shutdown ritual',
      'Over-communicate decisions',
    ],
  },
  {
    slug: 'presenting',
    name: 'Presenting well',
    tips: [
      'One idea per slide',
      'Say less than you show',
      'Open with the problem',
      'Rehearse the first minute',
      'End with the ask',
    ],
  },
  {
    slug: 'writing',
    name: 'Clear writing',
    tips: [
      'Lead with the point',
      'Cut the first paragraph',
      'Prefer short sentences',
      'Use concrete examples',
      'Read it aloud once',
    ],
  },
  {
    slug: 'sustainability',
    name: 'Sustainable habits',
    tips: [
      'Carry a refill bottle',
      'Fix before you replace',
      'Plan meals for the week',
      'Switch off standby devices',
      'Borrow, do not buy',
    ],
  },
  {
    slug: 'study',
    name: 'Study smarter',
    tips: [
      'Test yourself early',
      'Space your sessions',
      'Teach it to someone',
      'Sleep before an exam',
      'Summarise from memory',
    ],
  },
  {
    slug: 'design',
    name: 'Design basics',
    tips: [
      'Align to a grid',
      'Limit the palette',
      'Make contrast obvious',
      'Group related things',
      'Leave generous space',
    ],
  },
  {
    slug: 'wellbeing',
    name: 'Small wellbeing steps',
    tips: [
      'Walk after lunch',
      'Drink water first',
      'Look away from the screen',
      'Say no kindly',
      'Stretch between calls',
    ],
  },
  {
    slug: 'engineering',
    name: 'Engineering habits',
    tips: [
      'Write the test first',
      'Keep pull requests small',
      'Name things precisely',
      'Delete dead code',
      'Document the why',
    ],
  },
  {
    slug: 'teamwork',
    name: 'Better teamwork',
    tips: [
      'Clarify the owner',
      'Share context early',
      'Disagree, then commit',
      'Celebrate small wins',
      'Retro every sprint',
    ],
  },
  {
    slug: 'saving',
    name: 'Everyday saving',
    tips: [
      'Track one week of spending',
      'Cancel unused subscriptions',
      'Wait 48 hours to buy',
      'Automate a small transfer',
      'Review bills yearly',
    ],
  },
  {
    slug: 'photography',
    name: 'Photo composition',
    tips: [
      'Use the rule of thirds',
      'Find leading lines',
      'Shoot in soft light',
      'Frame with foreground',
      'Change your height',
    ],
  },
] as const;

export interface FlashSubject {
  slug: string;
  name: string;
  cards: ReadonlyArray<readonly [string, string]>;
}

export const FLASH_SUBJECTS: readonly FlashSubject[] = [
  {
    slug: 'web-basics',
    name: 'Web basics',
    cards: [
      ['What does HTTP stand for?', 'HyperText Transfer Protocol'],
      ['Which status code means "not found"?', '404'],
      ['What does CSS control?', 'Presentation and layout'],
      ['What is the DOM?', 'A tree model of the page'],
      ['What does HTTPS add to HTTP?', 'Encryption with TLS'],
    ],
  },
  {
    slug: 'statistics',
    name: 'Statistics',
    cards: [
      ['What is the mean?', 'Sum divided by count'],
      ['What is the median?', 'The middle value when sorted'],
      ['What does standard deviation measure?', 'Spread around the mean'],
      ['What is a p-value?', 'Probability of data this extreme if the null is true'],
      ['What is correlation?', 'How two variables move together'],
    ],
  },
  {
    slug: 'spanish-greetings',
    name: 'Spanish greetings',
    cards: [
      ['Hello', 'Hola'],
      ['Good morning', 'Buenos días'],
      ['Thank you', 'Gracias'],
      ['See you later', 'Hasta luego'],
      ['How are you?', '¿Cómo estás?'],
    ],
  },
  {
    slug: 'cell-biology',
    name: 'Cell biology',
    cards: [
      ['Powerhouse of the cell?', 'Mitochondrion'],
      ['Where is DNA stored?', 'The nucleus'],
      ['What do ribosomes make?', 'Proteins'],
      ['What does the cell membrane do?', 'Controls what enters and leaves'],
      ['Where does photosynthesis happen?', 'Chloroplasts'],
    ],
  },
  {
    slug: 'algorithms',
    name: 'Algorithms',
    cards: [
      ['Binary search time?', 'O(log n)'],
      ['Which structure is last in, first out?', 'A stack'],
      ['What does a hash map give you?', 'Average O(1) lookup'],
      ['What is recursion?', 'A function that calls itself'],
      ['Merge sort time?', 'O(n log n)'],
    ],
  },
  {
    slug: 'world-capitals',
    name: 'World capitals',
    cards: [
      ['Capital of Canada?', 'Ottawa'],
      ['Capital of Japan?', 'Tokyo'],
      ['Capital of Brazil?', 'Brasília'],
      ['Capital of Kenya?', 'Nairobi'],
      ['Capital of Australia?', 'Canberra'],
    ],
  },
  {
    slug: 'accounting',
    name: 'Accounting terms',
    cards: [
      ['What is an asset?', 'Something the business owns'],
      ['What is revenue?', 'Income from sales'],
      ['What is a liability?', 'Something the business owes'],
      ['What is equity?', 'Assets minus liabilities'],
      ['What does a balance sheet show?', 'Financial position at a date'],
    ],
  },
  {
    slug: 'music-theory',
    name: 'Music theory',
    cards: [
      ['How many notes in a major scale?', 'Seven'],
      ['What is a triad?', 'Three notes stacked in thirds'],
      ['What does tempo mean?', 'Speed of the beat'],
      ['What is an octave?', 'Eight notes apart, same letter'],
      ['What does forte mean?', 'Loud'],
    ],
  },
  {
    slug: 'chemistry',
    name: 'Chemistry basics',
    cards: [
      ['Symbol for sodium?', 'Na'],
      ['What is pH 7?', 'Neutral'],
      ['What is an ion?', 'A charged atom'],
      ['What is H2O?', 'Water'],
      ['What is a catalyst?', 'Speeds a reaction without being used up'],
    ],
  },
  {
    slug: 'git',
    name: 'Git essentials',
    cards: [
      ['Save changes locally?', 'git commit'],
      ['Copy a repository?', 'git clone'],
      ['See what changed?', 'git diff'],
      ['Create a branch?', 'git switch -c name'],
      ['Undo staging?', 'git restore --staged'],
    ],
  },
] as const;

export interface ResumeRole {
  slug: string;
  title: string;
  summary: string;
  skills: readonly string[];
  highlights: readonly string[];
}

export const RESUME_ROLES: readonly ResumeRole[] = [
  {
    slug: 'frontend',
    title: 'Frontend Engineer',
    summary: 'Builds fast, accessible interfaces and reliable component libraries.',
    skills: ['TypeScript', 'React', 'Accessibility', 'Testing', 'Performance'],
    highlights: [
      'Cut page load time by a measured amount',
      'Led a design system rollout',
      'Mentored two junior engineers',
    ],
  },
  {
    slug: 'designer',
    title: 'Product Designer',
    summary: 'Turns research into clear flows, prototypes and shipped interfaces.',
    skills: ['Prototyping', 'User research', 'Design systems', 'Workshops', 'Accessibility'],
    highlights: [
      'Redesigned onboarding with usability tests',
      'Built a shared component kit',
      'Ran weekly critique sessions',
    ],
  },
  {
    slug: 'data-analyst',
    title: 'Data Analyst',
    summary: 'Finds the signal in messy data and explains it plainly.',
    skills: ['SQL', 'Python', 'Dashboards', 'Experiments', 'Storytelling'],
    highlights: [
      'Automated a weekly reporting pipeline',
      'Designed an A/B test framework',
      'Presented findings to leadership',
    ],
  },
  {
    slug: 'project-manager',
    title: 'Project Manager',
    summary: 'Keeps cross-functional teams aligned, informed and on schedule.',
    skills: ['Planning', 'Risk management', 'Stakeholders', 'Agile', 'Budgeting'],
    highlights: [
      'Delivered a multi-team launch on time',
      'Introduced lightweight retros',
      'Reduced status meetings by a third',
    ],
  },
  {
    slug: 'teacher',
    title: 'Secondary Teacher',
    summary: 'Creates inclusive lessons that make hard ideas approachable.',
    skills: ['Curriculum design', 'Assessment', 'Classroom tech', 'Mentoring', 'Communication'],
    highlights: [
      'Rebuilt a unit around projects',
      'Led a peer observation group',
      'Raised participation with weekly quizzes',
    ],
  },
  {
    slug: 'marketer',
    title: 'Content Marketer',
    summary: 'Plans and writes content that earns attention and trust.',
    skills: ['Copywriting', 'SEO', 'Analytics', 'Email', 'Editing'],
    highlights: [
      'Grew newsletter subscribers steadily',
      'Launched a case study series',
      'Built an editorial calendar',
    ],
  },
  {
    slug: 'backend',
    title: 'Backend Engineer',
    summary: 'Designs dependable services with clear contracts and good observability.',
    skills: ['Node.js', 'PostgreSQL', 'APIs', 'Testing', 'Observability'],
    highlights: [
      'Migrated a service with zero downtime',
      'Introduced contract tests',
      'Halved incident response time',
    ],
  },
  {
    slug: 'researcher',
    title: 'UX Researcher',
    summary: 'Plans studies that give teams confident, honest answers.',
    skills: ['Interviews', 'Survey design', 'Synthesis', 'Facilitation', 'Reporting'],
    highlights: [
      'Ran a mixed-methods study end to end',
      'Created a research repository',
      'Trained PMs to interview well',
    ],
  },
] as const;

export interface Pitch {
  slug: string;
  name: string;
  problem: string;
  solution: string;
  proof: readonly string[];
  ask: string;
}

export const PITCHES: readonly Pitch[] = [
  {
    slug: 'meal-planner',
    name: 'Weekly meal planner',
    problem: 'Households waste food because planning is tedious.',
    solution: 'A planner that builds a shopping list from what is already in the kitchen.',
    proof: ['Pilot with 40 households', 'Less food thrown away', 'Weekly active use'],
    ask: 'Support to extend the pilot',
  },
  {
    slug: 'study-buddy',
    name: 'Peer study network',
    problem: 'Students study alone and lose motivation.',
    solution: 'Matched study groups with shared schedules and goals.',
    proof: ['Survey of 200 students', 'Higher attendance in groups', 'Waitlist from three courses'],
    ask: 'A campus partnership',
  },
  {
    slug: 'clinic-queue',
    name: 'Clinic queue tracker',
    problem: 'Patients wait without knowing how long.',
    solution: 'A live queue display and text updates.',
    proof: ['Two-clinic trial', 'Shorter perceived wait', 'Staff report fewer interruptions'],
    ask: 'Pilot funding',
  },
  {
    slug: 'repair-network',
    name: 'Local repair network',
    problem: 'Broken goods are thrown away because repair is hard to find.',
    solution: 'A directory and booking tool for local repairers.',
    proof: ['30 repairers signed up', 'First bookings in week one', 'Municipal interest'],
    ask: 'Seed investment',
  },
  {
    slug: 'carbon-ledger',
    name: 'Team carbon ledger',
    problem: 'Companies cannot see travel emissions per team.',
    solution: 'Automatic tracking from expense data with clear reports.',
    proof: ['Prototype on two datasets', 'Matches manual audits', 'Three design partners'],
    ask: 'Introductions to finance teams',
  },
  {
    slug: 'micro-lessons',
    name: 'Micro-lesson platform',
    problem: 'Training is long and rarely remembered.',
    solution: 'Five-minute lessons with spaced recall.',
    proof: [
      'Course completion doubled in a trial',
      'Learner feedback is positive',
      'Content authoring in minutes',
    ],
    ask: 'Pilot customers',
  },
] as const;

export interface ResearchTalk {
  slug: string;
  name: string;
  question: string;
  method: readonly string[];
  findings: readonly string[];
  next: readonly string[];
}

export const RESEARCH_TALKS: readonly ResearchTalk[] = [
  {
    slug: 'sleep-focus',
    name: 'Sleep and focus in students',
    question: 'Does consistent sleep change classroom focus?',
    method: ['Two-week diary study', 'Short attention tasks', 'Anonymous survey'],
    findings: [
      'Regular sleepers report steadier focus',
      'Late screen use shows weaker results',
      'Effect sizes are modest',
    ],
    next: ['Larger sample', 'Objective sleep tracking', 'Intervention pilot'],
  },
  {
    slug: 'remote-meetings',
    name: 'Remote meeting fatigue',
    question: 'What makes video meetings tiring?',
    method: ['Interviews with 12 staff', 'Calendar analysis', 'Pulse survey'],
    findings: [
      'Back-to-back calls are the main driver',
      'Cameras-on norms add pressure',
      'Agendas reduce length',
    ],
    next: ['Test meeting-free blocks', 'Share an agenda template', 'Re-survey in a quarter'],
  },
  {
    slug: 'urban-trees',
    name: 'Urban tree canopy and heat',
    question: 'Do shaded streets stay cooler?',
    method: ['Sensor readings', 'Satellite canopy maps', 'Street-level audit'],
    findings: [
      'Shaded streets read cooler at midday',
      'Surface material matters too',
      'Data gaps in older districts',
    ],
    next: ['More sensors', 'Seasonal comparison', 'Share open dataset'],
  },
  {
    slug: 'reading-apps',
    name: 'Reading apps for children',
    question: 'Which features keep young readers engaged?',
    method: ['Classroom observation', 'Usage logs', 'Teacher interviews'],
    findings: [
      'Short sessions beat long ones',
      'Read-aloud support helps new readers',
      'Rewards fade after a week',
    ],
    next: ['Test progress stories', 'Teacher dashboard', 'Longer study'],
  },
  {
    slug: 'open-data',
    name: 'Open data portals',
    question: 'Why do people abandon civic data portals?',
    method: ['Usability tests', 'Search log review', 'Expert interviews'],
    findings: [
      'Finding datasets is the main barrier',
      'Formats are inconsistent',
      'Plain-language summaries help',
    ],
    next: ['Redesign search', 'Standardise formats', 'Publish a guide'],
  },
  {
    slug: 'noise-learning',
    name: 'Classroom noise and learning',
    question: 'How does background noise affect recall?',
    method: ['Controlled listening tasks', 'Noise level logging', 'Self-report scales'],
    findings: [
      'Speech is more distracting than steady noise',
      'Younger pupils are more affected',
      'Quiet corners help',
    ],
    next: ['Field trial', 'Acoustic panels pilot', 'Teacher guidance'],
  },
] as const;

export interface StoryTopic {
  slug: string;
  name: string;
  scenes: readonly string[];
}

export const STORY_TOPICS: readonly StoryTopic[] = [
  {
    slug: 'product-demo',
    name: 'Product demo video',
    scenes: [
      'Hook: the problem in one line',
      'Show the empty state',
      'Create the first item',
      'Invite a teammate',
      'See changes appear live',
      'Share the result',
      'Call to action',
    ],
  },
  {
    slug: 'explainer',
    name: 'Explainer video',
    scenes: [
      'A relatable situation',
      'What goes wrong',
      'Introduce the idea',
      'How it works in three steps',
      'A small example',
      'The benefit',
      'Where to learn more',
    ],
  },
  {
    slug: 'travel-vlog',
    name: 'Travel vlog',
    scenes: [
      'Arrival shot',
      'Morning market',
      'Local food',
      'A walk with a view',
      'Unexpected moment',
      'Sunset',
      'Reflection and sign-off',
    ],
  },
  {
    slug: 'tutorial',
    name: 'Tutorial video',
    scenes: [
      'What you will build',
      'Tools you need',
      'Step one',
      'Step two',
      'Common mistake',
      'Final result',
      'Next steps',
    ],
  },
  {
    slug: 'brand-story',
    name: 'Brand story film',
    scenes: [
      'Where we started',
      'The problem we saw',
      'First prototype',
      'The people behind it',
      'A customer story',
      'What we believe',
      'Join us',
    ],
  },
  {
    slug: 'event-recap',
    name: 'Event recap',
    scenes: [
      'Doors open',
      'Opening remarks',
      'Best moments',
      'Audience reactions',
      'Behind the scenes',
      'Thank-yous',
      'See you next year',
    ],
  },
  {
    slug: 'short-film',
    name: 'Short film outline',
    scenes: [
      'Opening image',
      'Meet the character',
      'The call to action',
      'First obstacle',
      'Turning point',
      'Resolution',
      'Closing image',
    ],
  },
  {
    slug: 'social-reel',
    name: 'Social reel',
    scenes: [
      'Scroll-stopping first second',
      'Quick context',
      'The tip',
      'The proof',
      'The twist',
      'Follow prompt',
    ],
  },
] as const;

export interface QuoteTopic {
  slug: string;
  heading: string;
  lines: readonly string[];
}

/** Original one-liners (written for this catalogue, not quoted from anyone). */
export const QUOTE_TOPICS: readonly QuoteTopic[] = [
  {
    slug: 'start',
    heading: 'Start small',
    lines: [
      'A rough first version teaches more than a perfect plan.',
      'Begin with the smallest useful step.',
      'Momentum is built, not found.',
    ],
  },
  {
    slug: 'team',
    heading: 'Together',
    lines: [
      'Good teams make each other’s work easier.',
      'Share early; improve together.',
      'Clarity is a kindness.',
    ],
  },
  {
    slug: 'learn',
    heading: 'Keep learning',
    lines: [
      'Curiosity compounds.',
      'Ask the question you think is too simple.',
      'Review what worked and what did not.',
    ],
  },
  {
    slug: 'rest',
    heading: 'Rest well',
    lines: [
      'Rest is part of the work.',
      'A clear head solves more than a long night.',
      'Pause, then decide.',
    ],
  },
  {
    slug: 'craft',
    heading: 'Craft',
    lines: [
      'Care shows in the details.',
      'Make it work, make it clear, then make it lovely.',
      'Edit until it is simple.',
    ],
  },
  {
    slug: 'community',
    heading: 'Community',
    lines: [
      'Small kindnesses add up.',
      'Show up, listen, and help.',
      'Local effort, shared benefit.',
    ],
  },
] as const;
