import { DOT } from '../../lib/text';

/** The words over the job in the heading: what the panel is doing, then the company, if known. */
export const overJob = (doing: string, company?: string): string =>
  company === undefined || company.trim() === '' ? doing : `${doing}${DOT}${company.trim()}`;
