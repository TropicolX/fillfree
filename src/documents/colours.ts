import type { Colour } from './lines';

/*
 * The colours documents print in, as the PDF writes them and the preview draws them. A resume is
 * the person's document, not fillfree's, and a PDF can't read the stylesheet, so they're here and
 * not in tokens.css.
 */

/** Ink: what text and rules print in unless a template says otherwise. */
export const BLACK: Colour = '#000000';

/** Text on a band of colour. */
export const WHITE: Colour = '#ffffff';

/** Banner's band, headings and rules: deep navy, 11.5 to 1 against white. */
export const NAVY: Colour = '#1f3b57';

/** Accent's name, headings and rules: wine, 10.2 to 1 against white. */
export const WINE: Colour = '#7a1f2e';

/** Shaded's band behind each heading: light grey, with black on it at 17.6 to 1. */
export const GREY: Colour = '#ebebeb';
