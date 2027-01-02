import { AI_KINDS, SITES, VERSIONS } from './names';
import { daysShownAt, type PublicTotals } from './public';
import { BROWSERS, SYSTEMS } from './report';

/*
 * What the public page shows, worked out from the totals: each figure the page names, with its
 * label, in the order it shows them. Nothing here formats a number; the page does.
 */

/** A count under a label, as a short list shows it. */
export interface Row {
  readonly label: string;
  readonly n: number;
}

export interface SiteRow {
  readonly label: string;
  readonly started: number;
  readonly finished: number;
  readonly filled: number;
  readonly left: number;
}

export interface StepRow {
  readonly label: string;
  readonly reached: number;
  readonly finished: number;
}

export interface Figures {
  /** Every report since the first. */
  readonly reports: number;
  /** Every site's fills and fields added up. */
  readonly fills: Omit<SiteRow, 'label'>;
  readonly sent: number;
  readonly interviews: number;
  readonly offers: number;
  /** The last 30 days, oldest first, each with how many installs reported. */
  readonly days: readonly { readonly day: string; readonly installs: number }[];
  readonly sites: readonly SiteRow[];
  readonly steps: readonly StepRow[];
  readonly resumes: { readonly read: number; readonly notRead: number; readonly skipped: number };
  /** The kinds of AI connected, most first; none that wasn't. */
  readonly ai: readonly Row[];
  /** Every error code shown, by code alone, most first. */
  readonly errors: readonly Row[];
  readonly browsers: readonly Row[];
  readonly systems: readonly Row[];
  readonly versions: readonly Row[];
}

/** The sites in SPEC 2.9's order, as the page names them. */
const SITE_LABELS: Readonly<Record<(typeof SITES)[number], string>> = {
  Workday: 'Workday',
  Greenhouse: 'Greenhouse',
  Lever: 'Lever',
  Ashby: 'Ashby',
  LinkedIn: 'LinkedIn',
  'another site': 'Other sites',
};

/**
 * Setup's steps by the names setup shows. The practice run's done screen is part of the practice
 * run, which is finished as its run ends, so it has no row of its own.
 */
const STEP_LABELS = [
  ['welcome', 'Welcome'],
  ['resume', 'Your resume'],
  ['ai', 'Your AI'],
  ['profile', 'Your profile'],
  ['answers', 'Answer once'],
  ['pin', 'Pin it'],
  ['practice', 'Practice run'],
  ['set', 'All set'],
] as const;

const AI_LABELS: Readonly<Record<(typeof AI_KINDS)[number], string>> = {
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  desktop: 'Claude’s app',
  'chrome-ai': 'Chrome’s built-in AI',
  ollama: 'Ollama',
  'lm-studio': 'LM Studio',
  local: 'another local server',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter',
  compatible: 'another endpoint',
};

const BROWSER_LABELS: Readonly<Record<(typeof BROWSERS)[number], string>> = {
  chrome: 'Chrome',
  edge: 'Edge',
  firefox: 'Firefox',
};

const SYSTEM_LABELS: Readonly<Record<(typeof SYSTEMS)[number], string>> = {
  mac: 'macOS',
  win: 'Windows',
  linux: 'Linux',
  cros: 'ChromeOS',
  android: 'Android',
  openbsd: 'OpenBSD',
  fuchsia: 'Fuchsia',
};

const ERROR = /^error (E\d{3})(?: on .+)?$/u;

/** The rows with a count, most first; rows with the same count keep their order. */
const mostFirst = (rows: readonly Row[]) =>
  rows.filter(({ n }) => n > 0).toSorted((a, b) => b.n - a.n);

/** The figures in `totals`, read at `now`. */
export function figuresOf({ total, days }: PublicTotals, now: Date): Figures {
  const of = (name: string) => total[name] ?? 0;
  const sites = SITES.map((site) => ({
    label: SITE_LABELS[site],
    started: of(`fills started: ${site}`),
    finished: of(`fills finished: ${site}`),
    filled: of(`fields filled: ${site}`),
    left: of(`fields left: ${site}`),
  }));
  const sum = (part: keyof Omit<SiteRow, 'label'>) =>
    sites.reduce((all, site) => all + site[part], 0);
  const errors = new Map<string, number>();
  for (const [name, n] of Object.entries(total)) {
    const code = ERROR.exec(name)?.[1];
    if (code !== undefined) errors.set(code, (errors.get(code) ?? 0) + n);
  }
  return {
    reports: of('reports'),
    fills: {
      started: sum('started'),
      finished: sum('finished'),
      filled: sum('filled'),
      left: sum('left'),
    },
    sent: of('applications sent'),
    interviews: of('interviews'),
    offers: of('offers'),
    days: daysShownAt(now).map((day) => ({ day, installs: days[day]?.['reports'] ?? 0 })),
    sites,
    steps: STEP_LABELS.map(([id, label]) => ({
      label,
      reached: of(`setup reached: ${id}`),
      finished: of(`setup finished: ${id}`),
    })),
    resumes: {
      read: of('resume read'),
      notRead: of('resume not read'),
      skipped: of('resume skipped'),
    },
    ai: mostFirst(
      AI_KINDS.map((kind) => ({ label: AI_LABELS[kind], n: of(`AI connected: ${kind}`) })),
    ),
    errors: mostFirst(
      [...errors].toSorted(([a], [b]) => a.localeCompare(b)).map(([label, n]) => ({ label, n })),
    ),
    browsers: mostFirst(
      BROWSERS.map((id) => ({ label: BROWSER_LABELS[id], n: of(`browser: ${id}`) })),
    ),
    systems: mostFirst(SYSTEMS.map((id) => ({ label: SYSTEM_LABELS[id], n: of(`os: ${id}`) }))),
    versions: mostFirst([
      ...VERSIONS.map((version) => ({ label: version, n: of(`version: ${version}`) })),
      { label: 'Other versions', n: of('version: other') },
    ]),
  };
}
