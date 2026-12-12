import type { Profile } from '../profiles/profile';
import { PLAIN, plain, type Content, type Faces, type SetResume } from './plain';

/*
 * Timeline, the third resume template: Plain's header and headings, each section's text set in
 * from the left, with each entry's dates, a skill category's name and a certificate's date in the
 * column before it, so the dates run down the page. An ATS reads each line's dates before the
 * role, on the same line. Its measures are in points.
 */

/** Where the text starts: room for "May 2019 – May 2024" at 9.5 points, and a gutter. */
const COLUMN = 112;

/** `profile` set as Timeline sets it, in `faces`. */
export function timeline(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(profile, faces, { ...PLAIN, column: COLUMN }, undefined, content);
}
