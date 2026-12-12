import type { Profile } from '../profiles/profile';
import { WINE } from './colours';
import { PLAIN, plain, type Content, type Faces, type SetResume } from './plain';

/*
 * Accent, the seventh resume template: Plain, with the name, each section's heading and the rule
 * under it in wine, for a touch of colour with less ink than Banner's band. Its measures are in
 * points.
 */

/** `profile` set as Accent sets it, in `faces`. */
export function accent(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(
    profile,
    faces,
    { ...PLAIN, name: WINE, headings: WINE, rule: 1 },
    undefined,
    content,
  );
}
