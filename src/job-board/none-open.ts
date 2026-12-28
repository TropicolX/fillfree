import { z } from 'zod';
import { companyAsked } from '../jobs/company-asked';

/*
 * The companies whose job boards the collector reads and that have nothing open (DESIGN 7, "A
 * company by its name"): so that a search for one is told so, and not that nothing's found. They're
 * in one file, asked for whole, so whoever hosts it never learns which of them was looked for.
 */

/** The companies' names, as they write them. */
export const NoneOpen = z.array(z.string());

/**
 * What a company goes by among them: the letters and digits of its name as it's asked for, as some
 * are known only by their boards' names for them, "harbourferries".
 */
export const goesBy = (company: string): string => companyAsked(company).replaceAll(' ', '');
