import type { Profile } from '../profiles/profile';
import { PLAIN, plain, type Content, type Faces, type Look, type SetResume } from './plain';

/*
 * Capitals, the eighth resume template: Plain, with each section's heading in bold capitals and
 * no rule under it, so the headings alone mark the sections. Not letter-spaced: text extractors
 * break words where letters stand apart, and would read spaced capitals one letter a word. Its
 * measures are in points.
 */

/** Capitals' look: Plain's, its headings in capitals with no rule. */
export const CAPITALS: Look = {
  ...PLAIN,
  type: { ...PLAIN.type, heading: { size: 10, leading: 14 } },
  gaps: { ...PLAIN.gaps, section: 20 },
  capitals: true,
  rule: 0,
};

/** `profile` set as Capitals sets it, in `faces`. */
export function capitals(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(profile, faces, CAPITALS, undefined, content);
}
