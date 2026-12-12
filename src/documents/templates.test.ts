import { describe, expect, it } from 'vitest';
import { INTER_FOR_TESTS } from './inter.fixture';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { TEMPLATE_IDS } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

const HEADINGS = [
  'Summary',
  'Experience',
  'Education',
  'Skills',
  'Projects',
  'Certificates',
  'Languages',
];

describe.each(TEMPLATE_IDS.map((id) => [TEMPLATES[id].name, TEMPLATES[id]] as const))(
  'a resume set in %s',
  (_, template) => {
    it('marks the name and each section’s heading for what they are, and nothing else', () => {
      const { flows } = template.set(LINNEA, FACES);
      const roles = Object.values(flows).flatMap((blocks) =>
        blocks.flatMap((block) =>
          block.kind === 'paragraph' && block.role !== undefined
            ? [[block.role, block.runs.map(({ text }) => text).join('')]]
            : [],
        ),
      );
      expect(roles.map(([role, text = '']) => [role, text.toLowerCase()])).toEqual([
        ['name', 'linnea haverkamp'],
        ...HEADINGS.map((heading) => ['heading', heading.toLowerCase()]),
      ]);
    });
  },
);
