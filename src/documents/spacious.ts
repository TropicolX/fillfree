import type { Profile } from '../profiles/profile';
import { PLAIN, plain, type Content, type Faces, type Look, type SetResume } from './plain';

/*
 * Spacious, the sixth resume template: Plain's parts and order, larger and further apart inside
 * wider margins, so a resume with little on it yet fills its page. Its measures are in points.
 */

/** Spacious's look: Plain's, larger and further apart. */
export const SPACIOUS: Look = {
  ...PLAIN,
  type: {
    name: { size: 28, leading: 34 },
    headline: { size: 12.5, leading: 18 },
    contact: { size: 10, leading: 15 },
    heading: { size: 13, leading: 18 },
    entry: { size: 11.5, leading: 17 },
    small: { size: 10, leading: 14 },
    body: { size: 11, leading: 16.5 },
  },
  gaps: { section: 26, entry: 14 },
};

/** `profile` set as Spacious sets it, in `faces`. */
export function spacious(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(profile, faces, SPACIOUS, { sides: 60, ends: 56 }, content);
}
