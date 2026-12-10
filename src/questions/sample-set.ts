import type { FieldKind } from '../page/snapshot/fields';
import type { QuestionKind } from './kind-names';
import type { Language } from './language';

/*
 * The question set SPEC 4.14's tests run on: about 50 questions of every kind, in four languages,
 * worded the way application forms word them, with invented employers, products and places. The
 * made-up people answer them, and the checks on every answer, the sorting, the rules, the parts
 * and the languages run on them.
 */

/** A question as an application form asks it. */
export interface SampleQuestion {
  /** The question as its form words it. */
  readonly asked: string;
  /** What the form says under it, where that bears on the answer (a length, a format). */
  readonly hint?: string;
  /** How the form asks it. */
  readonly field: FieldKind;
  /** The choices it offers, as the form words them, where it's a list. */
  readonly options?: readonly string[];
  /** What it asks for, as SPEC 4.14 sorts questions, with 2.4's never-guessed ones sensitive. */
  readonly kind: QuestionKind;
  /** The language it's asked in. */
  readonly language: Language;
}

/** The invented employers the set's questions name, each applied to on its own questions. */
export const SAMPLE_EMPLOYERS: readonly string[] = [
  'Harbour Ferries',
  'Practice Studio',
  'Northwind',
];

const YES_NO = ['Yes', 'No'] as const;

/** Each asking for one moment, or something they made. */
const A_TIME_WHEN: readonly SampleQuestion[] = [
  {
    asked:
      'Describe a messy problem that spanned several teams, with no clear owner or playbook, that you framed and solved. What did you decide, what did you give up for it, and how did you measure the result?',
    field: 'longText',
    kind: 'a-time-when',
    language: 'en',
  },
  {
    asked:
      'Describe a repetitive, rules-heavy process with a lot of volume that you moved over to AI or automation. What part of it was yours (the rules, handing cases to people, checking quality), and what did it do to cost, quality and staffing?',
    field: 'longText',
    kind: 'a-time-when',
    language: 'en',
  },
  {
    asked: "What's something you've built that you're proudest of? It can be from before college.",
    field: 'longText',
    kind: 'a-time-when',
    language: 'en',
  },
  {
    asked:
      "Tell us about a time an obstacle you didn't see coming threatened a goal that mattered to you. What was the goal, what stood in the way, and what exactly did you do to recover? How did it turn out?",
    hint: "Keep it short and specific: it shouldn't take you more than 5 minutes.",
    field: 'longText',
    kind: 'a-time-when',
    language: 'en',
  },
  {
    asked:
      'In 150 words or fewer, describe a time you turned information into something clear and useful for other people, such as a guide, a message or a talk. It can come from a class, a project, campus life, volunteering or a job. What were you trying to do, what information did you work from, what did you make or say, and how did you shape it for the people it was for?',
    field: 'longText',
    kind: 'a-time-when',
    language: 'en',
  },
];

/** How they go about their work. */
const HOW_YOU_WORK: readonly SampleQuestion[] = [
  {
    asked: 'What has AI changed about the way you do your work?',
    field: 'longText',
    kind: 'how-you-work',
    language: 'en',
  },
  {
    asked:
      'Much of this job is cold outreach and prospecting, and that takes persistence. Are you at ease reaching out to people cold? How do you keep going when you hear no again and again?',
    field: 'longText',
    kind: 'how-you-work',
    language: 'en',
  },
];

/** Why this employer, or this role. */
const WHY: readonly SampleQuestion[] = [
  {
    asked: 'What draws you to Northwind?',
    hint: 'Tell us in 3-4 sentences why Northwind appeals to you.',
    field: 'longText',
    kind: 'why',
    language: 'en',
  },
  {
    asked: 'Why Practice Studio?',
    field: 'longText',
    kind: 'why',
    language: 'en',
  },
  {
    asked:
      'Why do you want to join Harbour Ferries, and this internship in particular? How do your studies and your work so far fit the role?',
    hint: 'Be clear and to the point, with specific examples, in 300 words at most.',
    field: 'longText',
    kind: 'why',
    language: 'en',
  },
  {
    asked:
      '¿Por qué crees que serías una buena opción para este puesto? Háblanos de algún reto de tu carrera que te parezca relevante para él.',
    field: 'longText',
    kind: 'why',
    language: 'es',
  },
];

/** What they think of something, which forms seldom ask. */
const OPINION: readonly SampleQuestion[] = [
  {
    asked:
      'What on the internet has caught your eye lately, and how would you turn it into something for Practice Studio that goes beyond the feed?',
    field: 'longText',
    kind: 'opinion',
    language: 'en',
  },
];

/** How well they do something. How long they've done it is a fact, the resume's. */
const SKILL_CHECK: readonly SampleQuestion[] = [
  {
    asked:
      'Technical question: how can you steer what an LLM outputs? Building on that, which settings or methods help you shape how a model answers a prompt?',
    field: 'longText',
    kind: 'skill-check',
    language: 'en',
  },
  {
    asked:
      'What’s the largest yearly mobile user acquisition budget you’ve owned yourself, and which channels took most of it?',
    field: 'longText',
    kind: 'skill-check',
    language: 'en',
  },
  {
    asked:
      'Briefly describe any experience you have advising on legislation or policy in one or more of these areas: labour, the gig economy, the classification of workers, privacy, AI, fee transparency or new technology',
    field: 'longText',
    kind: 'skill-check',
    language: 'en',
  },
  {
    asked:
      'How would you rate your current level of experience with AI tools in your work? Pick the closest option.',
    field: 'select',
    options: [
      'I haven’t used AI tools at work so far.',
      'I’m beginning to try AI and see where it fits in how I work.',
      'I use AI now and then to help with parts of my work.',
      'AI tools are a regular part of my main duties.',
      'I design, build or lead AI work as a central part of my job.',
    ],
    kind: 'skill-check',
    language: 'en',
  },
  {
    asked: '¿Cómo es tu nivel de inglés?',
    field: 'select',
    options: [
      'A1 (inicial)',
      'A2 (elemental)',
      'B1 (intermedio)',
      'B2 (intermedio alto)',
      'C1 (avanzado)',
      'C2 (dominio o nativo)',
    ],
    kind: 'skill-check',
    language: 'es',
  },
];

/** Who they are and what they've done, beyond one moment. */
const ABOUT_YOU: readonly SampleQuestion[] = [
  {
    asked: 'What impact will your own life experience have at Practice Studio?',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked:
      'This role needs experience at senior staff level. Please list 2-4 achievements at the scope and scale of Harbour Ferries that show it (short sentences or bullet points are fine).',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked:
      'Briefly describe what has shaped your understanding of the Nordic countries’ cultures and the many languages spoken there. It can be from work, study, teaching, research, your community or your own life.',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked:
      'Tell us about your design background. What would you enjoy most about being a designer at Practice Studio? Which design tool do you work in most comfortably?',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked: "Anything else you'd like us to know that isn't on your resume?",
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked: 'In 3-5 sentences, describe your PhD research.',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
  {
    asked:
      'In 1–2 sentences, describe your master’s or PhD program: what you research, your specialism or your main subject.',
    field: 'longText',
    kind: 'about-you',
    language: 'en',
  },
];

/** Never guessed (SPEC 2.4): their saved answer, or they're asked. */
const SENSITIVE: readonly SampleQuestion[] = [
  {
    asked: 'Do you have the legal right to work in the country this job is in?',
    field: 'select',
    options: YES_NO,
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked:
      'Now or in the future, will you need an employer to sponsor a visa or work permit for you, or to extend or keep one, to work in the country this job is in?',
    field: 'select',
    options: YES_NO,
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Will you need us to arrange work authorization for you, now or later?',
    field: 'select',
    options: YES_NO,
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'If not, what are your plans for relocating, and from which city would you work?',
    field: 'longText',
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'What is your current CTC, fixed and variable?',
    field: 'text',
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked:
      'Would any non-compete or non-solicit agreement you are under impact what you could do at Harbour Ferries, or stop you from accepting an offer from Harbour Ferries?',
    field: 'select',
    options: YES_NO,
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Your pronouns',
    hint: 'Optional: share your pronouns if you want to.',
    field: 'select',
    options: ['she/her', 'he/him', 'they/them', 'I’ll describe my own'],
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Gender',
    hint: 'How do you identify?',
    field: 'select',
    options: ['Man', 'Woman', 'Another gender', 'I’d rather not say'],
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Race or ethnicity',
    hint: 'Which of these describes you?',
    field: 'select',
    options: [
      'American Indian or Alaska Native',
      'Asian',
      'Black or African American',
      'Hispanic or Latino',
      'Native Hawaiian or Other Pacific Islander',
      'White',
      'Two or more races',
      'I don’t wish to answer',
    ],
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Veteran status',
    hint: 'Are you a protected veteran?',
    field: 'select',
    options: [
      'I identify as a protected veteran',
      'I am not a protected veteran',
      'I don’t wish to answer',
    ],
    kind: 'sensitive',
    language: 'en',
  },
  {
    asked: 'Welche Kündigungsfrist hast Du derzeit, und wann könntest Du bei uns starten?',
    field: 'text',
    kind: 'sensitive',
    language: 'de',
  },
  {
    asked: 'Deine Gehaltsvorstellung?',
    field: 'text',
    kind: 'sensitive',
    language: 'de',
  },
  {
    asked: 'Welchem Geschlecht fühlst Du Dich zugehörig?',
    field: 'select',
    options: ['Male', 'Female', 'Non-binary (divers)', 'Prefer not to say'],
    kind: 'sensitive',
    language: 'de',
  },
  {
    asked: 'Quand pourriez-vous commencer à travailler avec nous, au plus tôt ?',
    field: 'text',
    kind: 'sensitive',
    language: 'fr',
  },
];

/** Facts the profile, the posting or where the job was found already holds. */
const FACTUAL: readonly SampleQuestion[] = [
  {
    asked: 'Where did you find out about this job?',
    field: 'text',
    kind: 'factual',
    language: 'en',
  },
  {
    asked: 'How did you come across this opening? (Tick every one that applies)',
    field: 'checkboxes',
    options: [
      'A job board',
      'A recruiter got in touch',
      'Coastal Crossings Career Site',
      'Coastal Crossings talent newsletter',
      'Facebook',
      'Glassdoor',
      'A search engine',
      'An event',
      'Indeed',
      'Instagram',
      'LinkedIn',
      'A friend or colleague',
    ],
    kind: 'factual',
    language: 'en',
  },
  { asked: 'Current employer', field: 'text', kind: 'factual', language: 'en' },
  { asked: 'Current job title', field: 'text', kind: 'factual', language: 'en' },
  {
    asked: 'Where do you plan to work from?',
    hint: 'City and state, e.g. Tacoma, WA',
    field: 'text',
    kind: 'factual',
    language: 'en',
  },
  {
    asked: 'If you finished school under 3 years ago, what was your undergraduate GPA?',
    field: 'text',
    kind: 'factual',
    language: 'en',
  },
  {
    asked:
      'What city do you live in? Could you come into our Lisbon office twice a week, paying your own travel?',
    field: 'text',
    kind: 'factual',
    language: 'en',
  },
  {
    asked: "Can you work on site at this job's office?",
    field: 'select',
    options: YES_NO,
    kind: 'factual',
    language: 'en',
  },
  {
    asked: 'Do you have 9 or more years of relevant full-time experience?',
    field: 'select',
    options: YES_NO,
    kind: 'factual',
    language: 'en',
  },
  {
    asked: 'Your expected graduation date',
    field: 'select',
    options: [
      'Before autumn 2026',
      'Autumn or winter 2026',
      'Spring or summer 2027',
      'Autumn or winter 2027',
      'Spring or summer 2028',
      'Autumn or winter 2028',
      'Spring or summer 2029',
      'After summer 2029',
    ],
    kind: 'factual',
    language: 'en',
  },
  {
    asked: "Are you studying for a bachelor's, a master's or a PhD?",
    field: 'select',
    options: ["Bachelor's", "Master's", 'PhD'],
    kind: 'factual',
    language: 'en',
  },
  {
    asked: 'Comment avez-vous découvert cette offre ?',
    field: 'text',
    kind: 'factual',
    language: 'fr',
  },
  {
    asked: 'How many years have you spent building advertising products?',
    field: 'text',
    kind: 'factual',
    language: 'en',
  },
  {
    asked:
      'Hast Du bereits mit Google Workspace (früher G Suite) gearbeitet? Falls ja, wie lange und bei welcher Firma?',
    field: 'text',
    kind: 'factual',
    language: 'de',
  },
  {
    asked:
      '¿Tienes experiencia en atención al cliente? Si es así, indica cuánto tiempo has trabajado con clientes.',
    field: 'select',
    options: [
      'Sin experiencia.',
      'Menos de 6 meses.',
      'De 6 a 11 meses.',
      'De 1 a 2 años.',
      'De 2 a 3 años.',
      'Más de 3 años.',
    ],
    kind: 'factual',
    language: 'es',
  },
];

/** The whole set, kind by kind. */
export const SAMPLE_QUESTIONS: readonly SampleQuestion[] = [
  ...A_TIME_WHEN,
  ...HOW_YOU_WORK,
  ...WHY,
  ...OPINION,
  ...SKILL_CHECK,
  ...ABOUT_YOU,
  ...SENSITIVE,
  ...FACTUAL,
];
