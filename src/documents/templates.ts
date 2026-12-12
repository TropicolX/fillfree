import type { Profile } from '../profiles/profile';
import { accent } from './accent';
import { banner } from './banner';
import { capitals } from './capitals';
import { classic } from './classic';
import { compact } from './compact';
import { editorial } from './editorial';
import { plain, type Content, type Faces, type SetResume } from './plain';
import { shaded } from './shaded';
import { spacious } from './spacious';
import type { TemplateId } from './template-ids';
import { timeline } from './timeline';
import type { Typeface } from './typefaces';

/**
 * How a template sets a profile, in the faces of each typeface it uses: as a resume, or with other
 * `content` under its header.
 */
export type SetTemplate = (
  profile: Profile,
  faces: FacesByTypeface,
  content?: Content,
) => SetResume;

/** A resume template: its name, as the Documents page shows it, and how it sets a profile. */
export interface Template {
  readonly name: string;
  readonly set: SetTemplate;
}

/** Each typeface's faces, for a template to set a profile in those it uses. */
export type FacesByTypeface = Readonly<Record<Typeface, Faces>>;

/** A template set in one typeface's faces. */
const setIn =
  (
    typeface: Typeface,
    set: (profile: Profile, faces: Faces, content?: Content) => SetResume,
  ): SetTemplate =>
  (profile, faces, content) =>
    set(profile, faces[typeface], content);

/** Every template, by its id. */
export const TEMPLATES: Readonly<Record<TemplateId, Template>> = {
  plain: {
    name: 'Plain',
    set: setIn('inter', (profile, faces, content) =>
      plain(profile, faces, undefined, undefined, content),
    ),
  },
  banner: { name: 'Banner', set: setIn('inter', banner) },
  timeline: { name: 'Timeline', set: setIn('inter', timeline) },
  classic: { name: 'Classic', set: setIn('source-serif', classic) },
  compact: { name: 'Compact', set: setIn('inter', compact) },
  spacious: { name: 'Spacious', set: setIn('inter', spacious) },
  accent: { name: 'Accent', set: setIn('inter', accent) },
  capitals: { name: 'Capitals', set: setIn('inter', capitals) },
  editorial: { name: 'Editorial', set: editorial },
  shaded: { name: 'Shaded', set: setIn('inter', shaded) },
};
