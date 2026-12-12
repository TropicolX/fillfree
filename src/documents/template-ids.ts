/**
 * The resume templates by the id the `resumeTemplate` setting keeps, in the order the Documents
 * page shows them. Apart from the templates themselves, so the settings don't load their fonts.
 */
export const TEMPLATE_IDS = [
  'plain',
  'banner',
  'timeline',
  'classic',
  'compact',
  'spacious',
  'accent',
  'capitals',
  'editorial',
  'shaded',
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];
