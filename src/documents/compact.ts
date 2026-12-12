import type { Profile } from '../profiles/profile';
import { PLAIN, plain, type Content, type Faces, type Look, type SetResume } from './plain';

/*
 * Compact, the fifth resume template: Plain's parts and order, smaller and closer together inside
 * narrower margins, for a long career on fewer pages. Nothing is set smaller than 9 points. Its
 * measures are in points.
 */

/** Compact's look: Plain's, smaller and closer together. */
export const COMPACT: Look = {
  ...PLAIN,
  type: {
    name: { size: 20, leading: 25 },
    headline: { size: 10, leading: 13.5 },
    contact: { size: 9, leading: 12 },
    heading: { size: 10.5, leading: 14 },
    entry: { size: 9.5, leading: 13 },
    small: { size: 9, leading: 12 },
    body: { size: 9, leading: 12.5 },
  },
  gaps: { section: 12, entry: 6 },
};

/** `profile` set as Compact sets it, in `faces`. */
export function compact(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(profile, faces, COMPACT, { sides: 44, ends: 40 }, content);
}
