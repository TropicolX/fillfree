import type { Profile } from '../profiles/profile';
import { PLAIN, plain, type Content, type Faces, type SetResume } from './plain';

/*
 * Classic, the fourth resume template: Plain's parts and order in Source Serif 4, a little larger
 * as a serif reads best, the name, headline and contact line centred. Its measures are in points.
 */

/** `profile` set as Classic sets it, in `faces`. */
export function classic(profile: Profile, faces: Faces, content?: Content): SetResume {
  return plain(
    profile,
    faces,
    {
      ...PLAIN,
      type: {
        ...PLAIN.type,
        heading: { size: 12.5, leading: 17 },
        entry: { size: 11, leading: 15.5 },
        body: { size: 10.5, leading: 15 },
      },
      centred: true,
    },
    undefined,
    content,
  );
}
