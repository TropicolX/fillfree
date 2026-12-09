import { describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { plan } from './plan';
import { workRightsAnswer } from './work-rights';

/* Someone who can work in Kenya, across the EU and EEA with sponsorship needed later, and would
   need sponsorship anywhere else. */
const workIn = ['KE', 'EU'];
const kenya: Standing = { topic: 'work', country: 'KE', choice: 'yes' };
const saved: Standing[] = [
  kenya,
  { topic: 'work', country: 'EU', choice: 'later' },
  { topic: 'elsewhere', choice: 'sponsor' },
];

const authorized = (
  asked: string,
  listed: string[] | null = workIn,
  answers = saved,
  jobIn: string[] = [],
) => workRightsAnswer('work-authorization', asked, listed, answers, jobIn);
const sponsorship = (
  asked: string,
  listed: string[] | null = workIn,
  answers = saved,
  jobIn: string[] = [],
) => workRightsAnswer('visa-sponsorship', asked, listed, answers, jobIn);

describe('answering the right to work from saved answers', () => {
  it('says they can work where they listed, a country or its region, and not elsewhere', () => {
    expect(authorized('Are you legally authorized to work in Kenya?')).toBe(true);
    expect(authorized('Are you legally authorized to work in Germany?')).toBe(true);
    expect(authorized('Are you eligible to work in the EU?')).toBe(true);
    expect(authorized('Are you legally authorized to work in Canada?')).toBe(false);
  });

  it('says whether they will need sponsorship, now or later', () => {
    const asked = (where: string) =>
      `Will you now or in the future require sponsorship to work in ${where}?`;
    expect(sponsorship(asked('Kenya'))).toBe(false);
    expect(sponsorship(asked('Germany'))).toBe(true);
    expect(sponsorship(asked('Canada'))).toBe(true);
  });

  it('takes a country’s own row before its region’s', () => {
    const listed = ['EU', 'DE'];
    const answers: Standing[] = [
      { topic: 'work', country: 'EU', choice: 'yes' },
      { topic: 'work', country: 'DE', choice: 'later' },
    ];
    expect(sponsorship('Do you require sponsorship to work in Germany?', listed, answers)).toBe(
      true,
    );
    expect(sponsorship('Do you require sponsorship to work in France?', listed, answers)).toBe(
      false,
    );
  });

  it('leaves it to the person when it isn’t theirs already', () => {
    // Where they can work hasn't been said.
    expect(authorized('Are you authorized to work in Kenya?', null)).toBeUndefined();
    // No country, or more than one.
    expect(
      authorized('Are you authorized to work in the country where this job is located?'),
    ).toBeUndefined();
    expect(authorized('Can you work in Kenya or Canada?')).toBeUndefined();
    // Citizenship isn't the right to work.
    expect(authorized('Are you a citizen of Kenya?')).toBeUndefined();
    expect(authorized('What is your nationality?')).toBeUndefined();
    // "Ask me each time" for everywhere else, or nothing said about it.
    const askEachTime: Standing[] = [
      { topic: 'work', country: 'KE', choice: 'yes' },
      { topic: 'elsewhere', choice: 'ask' },
    ];
    expect(authorized('Can you work in Canada?', ['KE'], askEachTime)).toBeUndefined();
    expect(authorized('Can you work in Canada?', ['KE'], [kenya])).toBeUndefined();
    // A listed country with no answer saved.
    expect(authorized('Can you work in Kenya?', ['KE'], [])).toBeUndefined();
  });
});

describe('a question about the right to work without sponsorship, or in several countries', () => {
  const without = (where: string) =>
    authorized(
      `Are you legally authorized to work in ${where} without requiring sponsorship now or in the future?`,
    );

  it('says yes only where no sponsorship is ever needed', () => {
    expect(without('Kenya')).toBe(true);
    // Sponsorship later, in the EU: not without it in the future.
    expect(without('Germany')).toBe(false);
    expect(without('Canada')).toBe(false);
    // Asked about now alone, sponsorship needed only later is a yes today.
    expect(authorized('Are you currently authorized to work in Germany without sponsorship?')).toBe(
      true,
    );
  });

  it('answers where every country it names gets the same answer, and leaves it where they differ', () => {
    expect(without('Canada or the United States')).toBe(false);
    expect(sponsorship('Will you require sponsorship to work in Canada or Australia?')).toBe(true);
    expect(authorized('Are you authorized to work in Germany and France?')).toBe(true);
    // Kenya yes, Canada no: the question is theirs to read.
    expect(without('Kenya or Canada')).toBeUndefined();
  });
});

describe('a question about the right to work that names no country', () => {
  /* Someone who needs no sponsorship in Kenya, and would need it anywhere else. */
  const kenya: Standing[] = [
    { topic: 'work', country: 'KE', choice: 'yes' },
    { topic: 'elsewhere', choice: 'sponsor' },
  ];
  const WHERE_POSTED =
    'Will you now or in the future require visa sponsorship to work in the location where this job is posted?';
  const BASED_IN = 'Are you legally authorised to work in the country this job is based in?';

  it('is answered for where the job is posted', () => {
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, ['NO'])).toBe(true);
    expect(authorized(BASED_IN, ['KE'], kenya, ['NO'])).toBe(false);
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, ['KE'])).toBe(false);
    expect(authorized(BASED_IN, ['KE'], kenya, ['KE'])).toBe(true);
    // A question with no words of where at all is about this job too.
    expect(sponsorship('Do you require visa sponsorship?', ['KE'], kenya, ['NO'])).toBe(true);
  });

  it('is left to the person where it asks about their own place, not the job’s', () => {
    for (const asked of [
      'Are you authorized to work in your current country of residence?',
      'Are you legally allowed to work in your home country?',
      'Do you need sponsorship to work in your country?',
      'Will you require sponsorship to work where you live?',
    ]) {
      expect([asked, authorized(asked, ['KE'], kenya, ['NO'])]).toEqual([asked, undefined]);
    }
  });

  it('is answered for a job posted in several places only where every one gets the same answer', () => {
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, ['NO', 'DE', 'GB'])).toBe(true);
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, ['NO', 'KE'])).toBeUndefined();
  });

  it('takes a region the job is posted in as each of its countries', () => {
    // The EU, for someone who listed only Kenya: everywhere else, in every one.
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, ['EU'])).toBe(true);
    // For someone who listed Germany alone, the EU's countries don't all agree.
    const germany: Standing[] = [
      { topic: 'work', country: 'DE', choice: 'yes' },
      { topic: 'elsewhere', choice: 'sponsor' },
    ];
    expect(sponsorship(WHERE_POSTED, ['DE'], germany, ['EU'])).toBeUndefined();
    // And for someone who listed the EU: their row for it, in every one.
    expect(sponsorship(WHERE_POSTED, workIn, saved, ['EU'])).toBe(true);
    expect(authorized(BASED_IN, workIn, saved, ['EU'])).toBe(true);
  });

  it('goes by the country a question names, over where the job is', () => {
    expect(sponsorship('Do you require sponsorship to work in Kenya?', ['KE'], kenya, ['NO'])).toBe(
      false,
    );
  });

  it('is left to the person where the job’s places aren’t known, or one is theirs to answer each time', () => {
    expect(sponsorship(WHERE_POSTED, ['KE'], kenya, [])).toBeUndefined();
    const askElsewhere: Standing[] = [
      { topic: 'work', country: 'KE', choice: 'yes' },
      { topic: 'elsewhere', choice: 'ask' },
    ];
    expect(sponsorship(WHERE_POSTED, ['KE'], askElsewhere, ['NO'])).toBeUndefined();
    expect(sponsorship(WHERE_POSTED, ['KE'], askElsewhere, ['KE'])).toBe(false);
  });
});

describe('a form’s question, read and answered the whole way', () => {
  it('fills “No”, never “Yes”, for someone who would need sponsorship in every country it names', () => {
    const asked: Field = {
      id: 'e1',
      kind: 'choice',
      label:
        'Are you legally authorized to work in Norway or Sweden without requiring sponsorship now or in the future?',
      group: '',
      hint: '',
      value: '',
      required: true,
      locked: false,
      limits: {},
      options: [
        { label: 'Yes', value: 'Yes', chosen: false },
        { label: 'No', value: 'No', chosen: false },
      ],
    };

    const [step] = plan([asked], { profile: undefined, workIn: ['KE'], saved });

    expect(step).toMatchObject({
      topic: 'work-authorization',
      by: 'code',
      from: 'saved',
      fit: { kind: 'option', option: { label: 'No' } },
    });
  });
});
