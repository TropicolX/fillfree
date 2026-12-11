import type { Profile } from '../profiles/profile';
import { banner } from './banner';
import { plain, type Faces, type SetResume } from './plain';
import type { TemplateId } from './template-ids';
import { timeline } from './timeline';

/** A resume template: its name, as the Documents page shows it, and how it sets a profile. */
export interface Template {
  readonly name: string;
  readonly set: (profile: Profile, faces: Faces) => SetResume;
}

/** Every template, by its id. */
export const TEMPLATES: Readonly<Record<TemplateId, Template>> = {
  plain: { name: 'Plain', set: plain },
  banner: { name: 'Banner', set: banner },
  timeline: { name: 'Timeline', set: timeline },
};
