import type { Profile } from '../profiles/profile';
import { GREY } from './colours';
import { PLAIN, plain, type Content, type Faces, type Look, type SetResume } from './plain';

/*
 * Shaded, the tenth resume template: Plain, with each section's heading in bold on a band of light
 * grey across the column and no rule. Its measures are in points.
 */

/**
 * Shaded's look: Plain's, its headings 11 on 16 on a grey band from 3 points above the line to 3
 * below, the text 6 points in; 16 points above each band and 8 below.
 */
export const SHADED: Look = {
  ...PLAIN,
  type: { ...PLAIN.type, heading: { size: 11, leading: 16 } },
  gaps: { ...PLAIN.gaps, section: 16 },
  rule: 0,
  shade: { colour: GREY, pad: 3, inset: 6 },
};

/** `profile` set as Shaded sets it, in `faces`. */
export function shaded(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(profile, faces, SHADED, undefined, content);
}
