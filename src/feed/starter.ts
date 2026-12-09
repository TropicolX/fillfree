import type { Employer } from './employer-board';

/*
 * The employers the feed reads until the person says otherwise (SPEC 4.3: "a sensible starter
 * list"): well-known employers across the four boards fillfree reads, each checked on 2026-12-02
 * to have a public list with jobs on it. About 1,200 jobs in all: enough to fill the feed on the
 * first day, without a refresh that reads thousands. The person adds and removes their own.
 */
export const STARTER_EMPLOYERS: readonly Employer[] = [
  { board: 'greenhouse', name: 'airbnb', company: 'Airbnb' },
  { board: 'greenhouse', name: 'asana', company: 'Asana' },
  { board: 'greenhouse', name: 'dropbox', company: 'Dropbox' },
  { board: 'greenhouse', name: 'duolingo', company: 'Duolingo' },
  { board: 'greenhouse', name: 'figma', company: 'Figma' },
  { board: 'greenhouse', name: 'instacart', company: 'Instacart' },
  { board: 'greenhouse', name: 'pinterest', company: 'Pinterest' },
  { board: 'greenhouse', name: 'reddit', company: 'Reddit' },
  { board: 'lever', name: 'neon', company: 'Neon' },
  { board: 'lever', name: 'zoox', company: 'Zoox' },
  { board: 'ashby', name: 'notion', company: 'Notion' },
  { board: 'ashby', name: 'posthog', company: 'PostHog' },
  { board: 'ashby', name: 'ramp', company: 'Ramp' },
  { board: 'ashby', name: 'replit', company: 'Replit' },
  { board: 'workable', name: 'blueground', company: 'Blueground' },
  { board: 'workable', name: 'huggingface', company: 'Hugging Face' },
];
