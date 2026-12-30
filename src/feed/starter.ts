import type { Employer } from './employer-board';

/*
 * The employers the feed once started with, before the job board had their jobs (SPEC 4.3b). A list
 * kept then has them in it, whether or not the person ever looked at it.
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
