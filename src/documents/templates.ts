import type { Profile } from '../profiles/profile';
import { accent } from './accent';
import { banner } from './banner';
import { capitals } from './capitals';
import { classic } from './classic';
import { compact } from './compact';
import { plain, type Faces, type SetResume } from './plain';
import { spacious } from './spacious';
import type { TemplateId } from './template-ids';
import { timeline } from './timeline';
import type { Typeface } from './typefaces';

/**
 * A resume template: its name, as the Documents page shows it, the typeface it's set in, and how
 * it sets a profile in that typeface's faces.
 */
export interface Template {
  readonly name: string;
  readonly typeface: Typeface;
  readonly set: (profile: Profile, faces: Faces) => SetResume;
}

/** Every template, by its id. */
export const TEMPLATES: Readonly<Record<TemplateId, Template>> = {
  plain: { name: 'Plain', typeface: 'inter', set: plain },
  banner: { name: 'Banner', typeface: 'inter', set: banner },
  timeline: { name: 'Timeline', typeface: 'inter', set: timeline },
  classic: { name: 'Classic', typeface: 'source-serif', set: classic },
  compact: { name: 'Compact', typeface: 'inter', set: compact },
  spacious: { name: 'Spacious', typeface: 'inter', set: spacious },
  accent: { name: 'Accent', typeface: 'inter', set: accent },
  capitals: { name: 'Capitals', typeface: 'inter', set: capitals },
};

/** Each typeface's faces, for every template to be set in its own. */
export type FacesByTypeface = Readonly<Record<Typeface, Faces>>;

/** The faces `template` is set in. */
export const facesFor = (faces: FacesByTypeface, template: TemplateId): Faces =>
  faces[TEMPLATES[template].typeface];
