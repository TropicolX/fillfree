import { PLAIN, plain, type Look } from './plain';
import type { SetTemplate } from './templates';

/*
 * Editorial, the ninth resume template: Plain, with the name and each section's heading in
 * Source Serif 4 bold, the headings half a point larger, and everything else in Inter. Its
 * measures are in points.
 */

/** Editorial's look: Plain's, its headings 12.5 points on 17. */
export const EDITORIAL: Look = {
  ...PLAIN,
  type: { ...PLAIN.type, heading: { size: 12.5, leading: 17 } },
};

/** A profile set as Editorial sets it: in Inter, its name and headings in Source Serif 4 bold. */
export const editorial: SetTemplate = (profile, faces, content) =>
  plain(
    profile,
    { ...faces.inter, display: faces['source-serif'].bold },
    EDITORIAL,
    undefined,
    content,
  );
