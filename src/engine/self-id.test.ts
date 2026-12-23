import { describe, expect, it } from 'vitest';
import type { EthnicGroup, Standing } from '../bank/standing';
import type { Field, FieldOption } from '../page/snapshot/fields';
import type { NeverGuessed } from './classify';
import { fitWords } from './fit';
import { listCouldTake, savedFit, savedWords } from './saved-fit';
import { selfIdCardOf } from './self-id';

const asked = (label: string, labels: string[], more: Partial<Field> = {}): Field => ({
  id: 'e1',
  kind: 'choice',
  label,
  group: '',
  hint: '',
  value: '',
  options: labels.map((each, index): FieldOption => ({
    id: `o${String(index)}`,
    label: each,
    value: each,
    chosen: false,
  })),
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const picked = (field: Field, topic: NeverGuessed, answers: readonly Standing[]) => {
  const fitted = savedFit(field, topic, answers, null);
  return fitted === undefined ? undefined : fitWords(fitted);
};

const ofGroups = (...groups: EthnicGroup[]): Standing[] => [
  { topic: 'ethnicity', choice: 'groups', groups },
];
const DECLINED: Standing[] = [{ topic: 'ethnicity', choice: 'not-say' }];

/** A US form's one list, every group but Hispanic or Latino saying it isn't. */
const ONE_LIST = asked('Race / Ethnicity', [
  'Hispanic or Latino',
  'White (Not Hispanic or Latino)',
  'Black or African American (Not Hispanic or Latino)',
  'Asian (Not Hispanic or Latino)',
  'Native Hawaiian or Other Pacific Islander (Not Hispanic or Latino)',
  'American Indian or Alaska Native (Not Hispanic or Latino)',
  'Two or More Races (Not Hispanic or Latino)',
  'Decline To Self Identify',
]);

/** A form that splits the groups into finer ones, as British forms do. */
const SPLIT = asked('What is your ethnic group?', [
  'Asian or Asian British: Indian',
  'Asian or Asian British: Pakistani',
  'Black, Black British, Caribbean or African: African',
  'Black, Black British, Caribbean or African: Caribbean',
  'Mixed or multiple ethnic groups: White and Asian',
  'Mixed or multiple ethnic groups: White and Black African',
  'White: English, Welsh, Scottish, Northern Irish or British',
  'White: Irish',
  'Prefer not to say',
]);

describe('ethnicity from the groups that describe them', () => {
  it('picks a group’s option, and an option for more than one for two or more', () => {
    const list = asked('Race', [
      'Asian',
      'Black or African American',
      'Middle Eastern or North African',
      'White',
      'Two or more races',
      'I don’t wish to answer',
    ]);
    expect(picked(list, 'ethnicity', ofGroups('asian'))).toBe('Asian');
    expect(picked(list, 'ethnicity', ofGroups('black', 'white'))).toBe('Two or more races');
    // North African is the Middle East and North Africa's, not Black or African.
    expect(picked(list, 'ethnicity', ofGroups('mena'))).toBe('Middle Eastern or North African');
    expect(picked(list, 'ethnicity', ofGroups('black'))).toBe('Black or African American');
    expect(picked(list, 'ethnicity', DECLINED)).toBe('I don’t wish to answer');
  });

  it('fits a list that says “not Hispanic or Latino” only to someone who isn’t', () => {
    expect(picked(ONE_LIST, 'ethnicity', ofGroups('white'))).toBe('White (Not Hispanic or Latino)');
    expect(picked(ONE_LIST, 'ethnicity', ofGroups('hispanic'))).toBe('Hispanic or Latino');
    expect(picked(ONE_LIST, 'ethnicity', ofGroups('white', 'hispanic'))).toBe('Hispanic or Latino');
    expect(picked(ONE_LIST, 'ethnicity', ofGroups('black', 'white'))).toBe(
      'Two or More Races (Not Hispanic or Latino)',
    );
    expect(picked(ONE_LIST, 'ethnicity', ofGroups('pacific'))).toBe(
      'Native Hawaiian or Other Pacific Islander (Not Hispanic or Latino)',
    );
  });

  it('answers whether they’re Hispanic or Latino by whether that group is picked', () => {
    const question = asked('Are you Hispanic/Latino?', ['Yes', 'No', 'Decline To Self Identify']);
    expect(picked(question, 'ethnicity', ofGroups('white'))).toBe('No');
    expect(picked(question, 'ethnicity', ofGroups('white', 'hispanic'))).toBe('Yes');
    expect(picked(question, 'ethnicity', DECLINED)).toBe('Decline To Self Identify');
    // Under a section that asks about race, the field's own question is the one it answers.
    const inSection = asked('Are you Hispanic or Latino?', ['Yes', 'No'], {
      group: 'Race & Ethnicity',
    });
    expect(picked(inSection, 'ethnicity', ofGroups('white'))).toBe('No');
    expect(
      picked(
        asked('Are you Hispanic or Latino?', [], { kind: 'text' }),
        'ethnicity',
        ofGroups('asian'),
      ),
    ).toBe('No');
    // Asked as a list of the two.
    const two = asked('Ethnicity', ['Hispanic or Latino', 'Not Hispanic or Latino', 'I decline']);
    expect(picked(two, 'ethnicity', ofGroups('black'))).toBe('Not Hispanic or Latino');
    expect(picked(two, 'ethnicity', ofGroups('hispanic'))).toBe('Hispanic or Latino');
  });

  it('leaves Hispanic or Latino out of a list that doesn’t name it, as it’s asked on its own', () => {
    const races = asked('Race', [
      'White',
      'Black or African American',
      'Asian',
      'Two or more races',
    ]);
    expect(picked(races, 'ethnicity', ofGroups('white', 'hispanic'))).toBe('White');
    expect(picked(races, 'ethnicity', ofGroups('hispanic'))).toBeUndefined();
    // A closed list whose hint defines every group is still about race, not that question.
    const closed = asked('Race', [], {
      kind: 'combobox',
      hint: 'Hispanic or Latino: a person of Cuban, Mexican or other Spanish culture or origin.',
    });
    expect(savedWords(closed, 'ethnicity', ofGroups('white'), null)).toBe('White');
  });

  it('leaves it to them where a form splits a group, lacks one, or the groups come to several', () => {
    expect(picked(SPLIT, 'ethnicity', ofGroups('asian'))).toBeUndefined();
    expect(picked(SPLIT, 'ethnicity', ofGroups('black'))).toBeUndefined();
    expect(picked(SPLIT, 'ethnicity', ofGroups('white', 'asian'))).toBeUndefined();
    expect(picked(SPLIT, 'ethnicity', DECLINED)).toBe('Prefer not to say');
    const noMixed = asked('Race', ['White', 'Black', 'Asian']);
    expect(picked(noMixed, 'ethnicity', ofGroups('white', 'black'))).toBeUndefined();
    expect(picked(noMixed, 'ethnicity', ofGroups('white', 'pacific'))).toBeUndefined();
    expect(picked(noMixed, 'ethnicity', ofGroups('indigenous'))).toBeUndefined();
  });

  it('ticks each group’s own box where a form says to tick all that apply', () => {
    const boxes = asked(
      'Race (select all that apply)',
      [
        'American Indian or Alaska Native',
        'Asian',
        'Black or African American',
        'Hispanic or Latino',
        'White',
        'I don’t wish to answer',
      ],
      { kind: 'checkboxes' },
    );
    expect(picked(boxes, 'ethnicity', ofGroups('white', 'black'))).toBe(
      'Black or African American, White',
    );
    expect(picked(boxes, 'ethnicity', ofGroups('hispanic', 'white'))).toBe(
      'Hispanic or Latino, White',
    );
    expect(picked(boxes, 'ethnicity', DECLINED)).toBe('I don’t wish to answer');
    // A group with no box of its own, or several, is theirs to tick.
    expect(picked(boxes, 'ethnicity', ofGroups('white', 'pacific'))).toBeUndefined();
    const split = asked(
      'Ethnic group (tick all that apply)',
      SPLIT.options.map(({ label }) => label),
      {
        kind: 'checkboxes',
      },
    );
    expect(picked(split, 'ethnicity', ofGroups('asian'))).toBeUndefined();
    // Another question's one saved answer ticks its one box, as it's all they said.
    const orientation = asked(
      'Sexual orientation (select all that apply)',
      ['Gay', 'Queer', 'Prefer not to say'],
      {
        kind: 'checkboxes',
      },
    );
    expect(
      picked(orientation, 'sexual-orientation', [{ topic: 'orientation', choice: 'gay' }]),
    ).toBe('Gay');
    expect(
      picked(orientation, 'sexual-orientation', [{ topic: 'orientation', choice: 'not-say' }]),
    ).toBe('Prefer not to say');
  });

  it('ticks the box for the pronouns they saved in a group of boxes, and leaves a group without one', () => {
    const pronouns = asked(
      'Pronouns',
      [
        'He/him',
        'She/her',
        'They/them',
        'Xe/xem',
        'Ze/hir',
        'Ey/em',
        'Hir/hir',
        'Fae/faer',
        'Hu/hu',
        'Use name only',
        'Custom',
      ],
      { kind: 'checkboxes' },
    );
    for (const [choice, box] of [
      ['he', 'He/him'],
      ['she', 'She/her'],
      ['they', 'They/them'],
    ] as const) {
      expect(picked(pronouns, 'pronouns', [{ topic: 'pronouns', choice }])).toBe(box);
    }
    // No box declines here: using their name only is another answer, not "prefer not to say".
    expect(
      picked(pronouns, 'pronouns', [{ topic: 'pronouns', choice: 'not-say' }]),
    ).toBeUndefined();
    // "She/they" is neither she/her nor they/them, so a group with only that is theirs.
    const mixed = asked('Pronouns', ['He/they', 'She/they'], { kind: 'checkboxes' });
    expect(picked(mixed, 'pronouns', [{ topic: 'pronouns', choice: 'they' }])).toBeUndefined();
  });

  it('ticks a gender’s box, but not for someone who said they’re trans, whose group it is', () => {
    const gender = asked(
      'Gender identity (select all that apply)',
      ['Man', 'Woman', 'Non-binary', 'Transgender', 'Prefer not to say'],
      { kind: 'checkboxes' },
    );
    expect(picked(gender, 'gender', [{ topic: 'gender', choice: 'woman' }])).toBe('Woman');
    expect(
      picked(gender, 'gender', [
        { topic: 'gender', choice: 'woman' },
        { topic: 'transgender', choice: 'no' },
      ]),
    ).toBe('Woman');
    expect(
      picked(gender, 'gender', [
        { topic: 'gender', choice: 'woman' },
        { topic: 'transgender', choice: 'yes' },
      ]),
    ).toBeUndefined();
  });

  it('writes the groups in a text field, and never answers being a person of colour', () => {
    const box = asked('Ethnicity', [], { kind: 'text' });
    expect(picked(box, 'ethnicity', ofGroups('white', 'black'))).toBe('Black or African, White');
    // A question naming Hispanic or Latino among other groups, or with race, asks for the groups.
    for (const label of [
      'Race / ethnicity (e.g. White, Hispanic, Asian)',
      'Race (incl. Hispanic)',
    ]) {
      const named = asked(label, [], { kind: 'text' });
      expect(picked(named, 'ethnicity', ofGroups('white'))).toBe('White');
      expect(savedWords(named, 'ethnicity', ofGroups('white'), null)).toBe('White');
    }
    const ofColour = asked('Do you identify as a person of color?', [
      'Yes',
      'No',
      'Prefer not to say',
    ]);
    for (const answers of [ofGroups('black'), ofGroups('white'), DECLINED]) {
      expect(picked(ofColour, 'ethnicity', answers)).toBeUndefined();
      expect(listCouldTake(ofColour, 'ethnicity', answers, null)).toBe(false);
    }
  });
});

describe('sexual orientation, being transgender, religion and pronouns', () => {
  it('picks the one option that says the orientation, or leaves it to them', () => {
    const list = asked('Sexual orientation', [
      'Heterosexual or straight',
      'Gay or lesbian',
      'Bisexual',
      'Asexual',
      'Queer',
      'Pansexual',
      'I prefer not to say',
    ]);
    const as = (choice: Extract<Standing, { topic: 'orientation' }>['choice']) =>
      picked(list, 'sexual-orientation', [{ topic: 'orientation', choice }]);
    expect(as('straight')).toBe('Heterosexual or straight');
    expect(as('lesbian')).toBe('Gay or lesbian');
    expect(as('gay')).toBe('Gay or lesbian');
    expect(as('pansexual')).toBe('Pansexual');
    expect(as('not-say')).toBe('I prefer not to say');
    // Two options hold "gay": theirs to choose.
    const split = asked('Sexual orientation', ['Gay man', 'Gay woman / Lesbian', 'Straight']);
    expect(
      picked(split, 'sexual-orientation', [{ topic: 'orientation', choice: 'gay' }]),
    ).toBeUndefined();
    expect(picked(split, 'sexual-orientation', [{ topic: 'orientation', choice: 'lesbian' }])).toBe(
      'Gay woman / Lesbian',
    );
  });

  it('answers whether they’re transgender from their own answer before a declined gender', () => {
    const yesNo = asked('Do you identify as transgender?', ['Yes', 'No', 'Prefer not to say']);
    const words = asked('Are you transgender?', ['Transgender', 'Cisgender', 'Prefer not to say']);
    const said = (choice: 'yes' | 'no' | 'not-say'): Standing[] => [
      { topic: 'gender', choice: 'not-say' },
      { topic: 'transgender', choice },
    ];
    expect(picked(yesNo, 'transgender', said('yes'))).toBe('Yes');
    expect(picked(yesNo, 'transgender', said('no'))).toBe('No');
    expect(picked(words, 'transgender', said('yes'))).toBe('Transgender');
    expect(picked(words, 'transgender', said('no'))).toBe('Cisgender');
    expect(picked(words, 'transgender', said('not-say'))).toBe('Prefer not to say');
  });

  it('picks a religion only where one option says it', () => {
    const list = asked('Religion or belief', [
      'No religion',
      'Christian (including Church of England, Catholic, Protestant and all other Christian denominations)',
      'Buddhist',
      'Hindu',
      'Jewish',
      'Muslim',
      'Sikh',
      'Any other religion',
      'Prefer not to say',
    ]);
    const as = (choice: Extract<Standing, { topic: 'religion' }>['choice']) =>
      picked(list, 'religion', [{ topic: 'religion', choice }]);
    expect(as('none')).toBe('No religion');
    expect(as('christian')).toMatch(/^Christian \(including/);
    expect(as('sikh')).toBe('Sikh');
    // "None of the above" isn't no religion, and a form of denominations is theirs.
    const others = asked('Religion', ['Atheist', 'Agnostic', 'None of the above']);
    expect(picked(others, 'religion', [{ topic: 'religion', choice: 'none' }])).toBeUndefined();
    const denominations = asked('Religion', ['Catholic', 'Protestant', 'Orthodox']);
    expect(
      picked(denominations, 'religion', [{ topic: 'religion', choice: 'christian' }]),
    ).toBeUndefined();
  });

  it('picks pronouns, never a pair that isn’t theirs, and writes them in a text field', () => {
    const list = asked('Pronouns', [
      'She/her',
      'He/him',
      'They/them',
      'She/they',
      'Prefer not to say',
    ]);
    expect(picked(list, 'pronouns', [{ topic: 'pronouns', choice: 'she' }])).toBe('She/her');
    expect(picked(list, 'pronouns', [{ topic: 'pronouns', choice: 'they' }])).toBe('They/them');
    const box = asked('Pronouns', [], { kind: 'text' });
    expect(picked(box, 'pronouns', [{ topic: 'pronouns', choice: 'he' }])).toBe('He/him');
    expect(picked(box, 'pronouns', [{ topic: 'pronouns', choice: 'not-say' }])).toBe(
      'Prefer not to say',
    );
  });
});

describe('being LGBTQ+, from orientation and being transgender', () => {
  const question = asked('Do you identify as a member of the LGBTQ+ community?', [
    'Yes',
    'No',
    'I prefer not to say',
  ]);
  const said = (
    orientation?: Extract<Standing, { topic: 'orientation' }>['choice'],
    transgender?: 'yes' | 'no' | 'not-say',
  ): Standing[] => [
    ...(orientation === undefined ? [] : [{ topic: 'orientation' as const, choice: orientation }]),
    ...(transgender === undefined ? [] : [{ topic: 'transgender' as const, choice: transgender }]),
  ];

  it('says yes for gay, lesbian, bisexual, queer, pansexual or transgender, no for straight and not', () => {
    for (const orientation of ['gay', 'lesbian', 'bisexual', 'queer', 'pansexual'] as const) {
      expect(picked(question, 'lgbtq', said(orientation, 'no'))).toBe('Yes');
    }
    expect(picked(question, 'lgbtq', said('straight', 'yes'))).toBe('Yes');
    expect(picked(question, 'lgbtq', said(undefined, 'yes'))).toBe('Yes');
    expect(picked(question, 'lgbtq', said('straight', 'no'))).toBe('No');
    expect(picked(question, 'lgbtq', said('straight', 'not-say'))).toBe('I prefer not to say');
    expect(picked(question, 'lgbtq', said('not-say', 'no'))).toBe('I prefer not to say');
  });

  it('leaves it to them where their answers don’t say, as asexual alone doesn’t', () => {
    for (const answers of [
      said('asexual', 'no'),
      said('straight'),
      said(undefined, 'no'),
      [{ topic: 'gender', choice: 'not-say' } as const],
    ]) {
      expect(picked(question, 'lgbtq', answers)).toBeUndefined();
      expect(listCouldTake(question, 'lgbtq', answers, null)).toBe(false);
    }
    expect(listCouldTake(question, 'lgbtq', said('gay'), null)).toBe(true);
  });
});

describe('the card a queue asks a self-ID question on', () => {
  it('is the one "answer once" asks it on, ethnicity’s groups for Hispanic or Latino too', () => {
    const cardOf = (label: string, topic: NeverGuessed) => selfIdCardOf(asked(label, []), topic);

    expect(cardOf('Gender', 'gender')).toBe('gender');
    expect(cardOf('Race / Ethnicity', 'ethnicity')).toBe('ethnicity');
    expect(cardOf('Are you Hispanic or Latino?', 'ethnicity')).toBe('ethnicity');
    expect(cardOf('Sexual orientation', 'sexual-orientation')).toBe('orientation');
    expect(cardOf('Do you identify as transgender?', 'transgender')).toBe('transgender');
    expect(cardOf('Religion or belief', 'religion')).toBe('religion');
    expect(cardOf('Pronouns', 'pronouns')).toBe('pronouns');
    expect(cardOf('Veteran status', 'veteran-status')).toBe('veteran');
  });

  it('is none for being LGBTQ+ or a person of colour, which no one answer says', () => {
    expect(selfIdCardOf(asked('Do you identify as LGBTQ+?', []), 'lgbtq')).toBeUndefined();
    expect(
      selfIdCardOf(asked('Do you identify as a person of color?', []), 'ethnicity'),
    ).toBeUndefined();
  });
});
