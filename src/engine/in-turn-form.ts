import type { EntryLine } from '../page/sites/entries';
import type { Field } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import { fitWords } from './fit';
import type { Answers } from './plan';
import type { FormPage } from './run';

/*
 * For the tests: a form that takes a made-up person's jobs and schools one at a time, as Workable
 * does. "Add" opens the fields of one, "Update" puts it away on top as a line, and only then does
 * "Add" open the next.
 */

/** Three jobs, the newest first, and a school. */
export const IN_TURN: Answers = {
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
    experience: [
      {
        id: 'x1',
        title: 'Harbour Pilot',
        company: 'Practice Studio',
        start: '2021-03',
        current: true,
      },
      { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2017' },
      { id: 'x3', title: 'Cook', company: 'Kelpline', start: '2015-06' },
    ],
    education: [{ id: 's1', institution: 'Example Maritime Academy' }],
  }),
  saved: [],
  workIn: null,
};

type Kind = 'Experience' | 'Education';
const KINDS = ['Experience', 'Education'] as const;
const PARTS: Record<Kind, string[]> = {
  Experience: ['Title', 'Company', 'Industry', 'Start date'],
  Education: ['School', 'Degree'],
};

/**
 * Such a form in memory, with an email box of its own. `needs` are the parts it won't put one away
 * without; a part in `refuses` takes nothing, one in `others` a list's "Other", and one in `short`
 * no more than three letters. A line in `stuck`, by its first words, never comes out. `ticks` are
 * boxes to tick beside a job's parts, each read as ticked or not and filled as "Ticked". `asks` are
 * questions of the form's own, each a box for words.
 */
export function formInTurn({
  needs = ['Title', 'School'],
  refuses = [],
  others = [],
  short = [],
  stuck = [],
  ticks = [],
  asks = [],
}: Partial<
  Record<'needs' | 'refuses' | 'others' | 'short' | 'stuck' | 'ticks' | 'asks', string[]>
> = {}) {
  const lines: Record<Kind, EntryLine[]> = { Experience: [], Education: [] };
  const opened: Partial<Record<Kind, Field[]>> = {};
  const email: Field = {
    id: 'email',
    kind: 'text',
    label: 'Email',
    group: '',
    hint: '',
    value: '',
    options: [],
    required: true,
    locked: false,
    limits: {},
  };
  const own = [email, ...asks.map((label) => ({ ...email, id: label, label, required: false }))];
  let ids = 0;
  const tried: string[] = [];
  const pressed: string[] = [];
  /** Opens one, with these words in it. */
  const open = (kind: Kind, words: Partial<Record<string, string>> = {}) => {
    ids += 1;
    const boxes = kind === 'Experience' ? ticks : [];
    opened[kind] = [...PARTS[kind], ...boxes].map((label) => ({
      ...email,
      ...(boxes.includes(label) ? { kind: 'checkbox' as const } : {}),
      id: `${label} ${String(ids)}`,
      label,
      required: needs.includes(label),
      limits: {
        ...(label === 'Start date' ? { format: 'MM/YYYY' } : {}),
        ...(short.includes(label) ? { maxLength: 3 } : {}),
      },
      value: words[label] ?? (boxes.includes(label) ? false : ''),
    }));
  };
  const all = () => [...own, ...(opened.Experience ?? []), ...(opened.Education ?? [])];
  /** The form as it's read now, and its two buttons. */
  const fields = (): Field[] => [
    ...own.map((each) => ({ ...each })),
    ...KINDS.flatMap((kind) =>
      (opened[kind] ?? []).map((each) => ({
        ...each,
        group: `${kind} ${String(lines[kind].length + 1)}`,
        lines: lines[kind],
      })),
    ),
  ];
  const adds = () => KINDS.map((section) => ({ id: section, section, lines: lines[section] }));
  const page: FormPage = {
    read: () => Promise.resolve(fields()),
    fill: (id, fit) => {
      const target = all().find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      tried.push(target.label);
      if (refuses.includes(target.label)) return Promise.resolve({ done: false, why: 'refused' });
      const other = others.includes(target.label);
      const said = other ? 'Other' : fitWords(fit);
      target.value = target.kind === 'checkbox' ? true : said;
      return Promise.resolve({
        done: true,
        value: said,
        ...(other ? { other } : {}),
      });
    },
    adds: () => Promise.resolve(adds()),
    add: (id) => {
      const kind = id as Kind;
      pressed.push(`Add ${kind}`);
      if (opened[kind] !== undefined) return Promise.resolve({ done: false, why: 'refused' });
      open(kind);
      return Promise.resolve({ done: true, value: kind });
    },
    putAway: (id) => {
      const kind = KINDS.find((each) => opened[each]?.some((field) => field.id === id));
      const parts = kind === undefined ? [] : (opened[kind] ?? []);
      pressed.push(`Update ${String(kind)}`);
      if (kind === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (parts.some(({ required, value }) => required && value === '')) {
        return Promise.resolve({ done: false, why: 'refused' });
      }
      const line = parts.map(({ label, value }) => ({ label, value: String(value) }));
      lines[kind] = [line, ...lines[kind]];
      opened[kind] = undefined;
      return Promise.resolve({ done: true, section: kind, line });
    },
    empty: (id, was) => {
      const target = all().find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (target.value !== was) return Promise.resolve({ done: false, why: 'changed' });
      target.value = '';
      return Promise.resolve({ done: true });
    },
    takeOut: (section, line) => {
      const kind = section as Kind;
      const same = (each: EntryLine) => JSON.stringify(each) === JSON.stringify(line);
      const at = lines[kind].findIndex(same);
      if (at === -1) return Promise.resolve({ done: false, why: 'changed' });
      const id = `line of ${line[0]?.value ?? ''}`;
      if (stuck.includes(id)) return Promise.resolve({ done: false, why: 'not-yet', at: id });
      pressed.push(`Delete ${kind}`);
      lines[kind] = lines[kind].toSpliced(at, 1);
      return Promise.resolve({ done: true });
    },
  };
  /** Those that are in, from the top, each by its first two parts. */
  const isIn = (kind: Kind) =>
    lines[kind].map((line) =>
      line
        .slice(0, 2)
        .map(({ value }) => value)
        .join(' / '),
    );
  return { page, pressed, tried, open, isIn, opened, lines, email, fields, adds };
}
