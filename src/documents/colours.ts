import type { Colour } from './lines';

/*
 * The colours documents print in, as the PDF writes them and the preview draws them. A resume is
 * the person's document, not fillfree's, and a PDF can't read the stylesheet, so they're here and
 * not in tokens.css.
 */

/** Ink: what text and rules print in unless a template says otherwise. */
export const BLACK: Colour = '#000000';
