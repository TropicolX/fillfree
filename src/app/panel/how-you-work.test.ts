import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { howAsks, howDraft, NOT_REALLY, sentence, toolsAsked } from './how-you-work';

/* How you work (SPEC 4.14; DESIGN 6): the card's taps for a made-up deck officer, and its draft. */

const skill = (id: string, name: string, category = '') => ({ id, name, category });

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  skills: [
    skill('s1', 'Chart plotter', 'Wayfinding'),
    skill('s2', 'Radar', 'Wayfinding'),
    skill('s3', 'Tide tables', 'Wayfinding'),
    skill('s4', 'Knots'),
    skill('s5', 'Logbook app', 'Ship logs'),
  ],
});

const PLOTTER = 'How do you use the Chart plotter on a crossing?';
const URGENT = 'How do you prioritise when everything is urgent?';
/** What their AI suggests a person might do on a way of working, and what for. */
const WAYS = {
  does: ['Sort by deadline', 'Ask what matters most'],
  uses: ['Keeping a crossing on time', 'Keeping the crew calm'],
};
const OFFERED = ['Chart plotter', 'Radar', 'Tide tables'];

describe('what the how-you-work card asks about a tool', () => {
  it('offers the tools on the resume the question names, then the resume’s of the same kind, each list ending “Not really”', () => {
    const { asks, lineLabel } = howAsks(PLOTTER, profile);

    expect(asks.map(({ prompt }) => prompt)).toEqual([
      'What do you use?',
      'What for?',
      'How often?',
    ]);
    expect(asks[0]?.choices.map(({ words }) => words)).toEqual([...OFFERED, NOT_REALLY]);
    for (const ask of asks) expect(ask.choices.at(-1)?.words).toBe(NOT_REALLY);
    expect(asks.map(({ many }) => many)).toEqual([true, true, false]);
    expect(lineLabel).toBe('A real example (optional)');
  });

  it('finds a tool a full stop follows, and offers no word only for its capital', () => {
    expect(
      toolsAsked('Tell us about your time at Harbourline. How do you use Radar.', profile),
    ).toEqual(['Radar', 'Chart plotter', 'Tide tables']);
    expect(toolsAsked('Describe how Wavecast fits your week.', profile)).toEqual([]);
  });

  it('asks about a way of working where the question doesn’t ask about using something, or names a tool only as a word', () => {
    const softer = Profile.parse({
      ...profile,
      skills: [...profile.skills, skill('s6', 'Crew briefings'), skill('s7', 'Ballast')],
    });

    expect(toolsAsked('How do you run your crew briefings?', softer)).toEqual([]);
    expect(toolsAsked('How do you use your ballast of patience on long days?', softer)).toEqual([]);
    expect(toolsAsked('How do you use Ballast when the sea is up?', softer)).toEqual(['Ballast']);
  });

  it('finds a one-word tool whose other capitals differ, or the resume writes small', () => {
    const written = Profile.parse({
      ...profile,
      skills: [skill('w1', 'SeaChart'), skill('w2', 'tidelog')],
    });

    expect(toolsAsked('How do you use Seachart on night watches?', written)).toEqual(['SeaChart']);
    expect(toolsAsked('How do you use Tidelog?', written)).toEqual(['tidelog']);
  });

  it('offers six at most', () => {
    const many = Profile.parse({
      ...profile,
      skills: Array.from({ length: 8 }, (_, at) =>
        skill(`k${String(at)}`, `Tool ${String(at)}`, 'Kit'),
      ),
    });

    expect(toolsAsked('How do you use Tool 0?', many)).toHaveLength(6);
  });

  it('offers the uses their AI suggested for the question, where it gave some', () => {
    const { asks } = howAsks(PLOTTER, profile, ['Planning a route', 'In fog']);

    expect(asks[1]?.choices.map(({ words }) => words)).toEqual([
      'Planning a route',
      'In fog',
      NOT_REALLY,
    ]);
  });
});

describe('what the how-you-work card asks about a way of working', () => {
  it('asks how they treat it, and how they do it in a line', () => {
    const { asks, lineLabel } = howAsks(
      'How do you prioritise when everything is urgent?',
      profile,
    );

    expect(asks.map(({ prompt }) => prompt)).toEqual(['How do you treat it?']);
    expect(asks[0]?.choices.map(({ words }) => words)).toEqual([
      'A firm rule',
      'A habit',
      'A starting point',
      NOT_REALLY,
    ]);
    expect(lineLabel).toBe('In a line, how you do it');
  });

  it('asks what they do and what for, from their AI, then how they treat it and for an example', () => {
    const { asks, lineLabel } = howAsks(URGENT, profile, undefined, WAYS);

    expect(asks.map(({ prompt }) => prompt)).toEqual([
      'What do you do?',
      'What for?',
      'How do you treat it?',
    ]);
    expect(asks.map(({ choices }) => choices.map(({ words }) => words))).toEqual([
      [...WAYS.does, NOT_REALLY],
      [...WAYS.uses, NOT_REALLY],
      ['A firm rule', 'A habit', 'A starting point', NOT_REALLY],
    ]);
    expect(asks.map(({ many }) => many)).toEqual([true, true, false]);
    expect(lineLabel).toBe('A real example (optional)');
  });

  it('asks no “What for?” where their AI gave no uses, and as it does without it where it gave nothing to do', () => {
    expect(
      howAsks(URGENT, profile, undefined, { does: WAYS.does, uses: [] }).asks.map(
        ({ prompt }) => prompt,
      ),
    ).toEqual(['What do you do?', 'How do you treat it?']);
    expect(howAsks(URGENT, profile, undefined, { does: [], uses: [] })).toEqual(
      howAsks(URGENT, profile),
    );
  });

  it('asks about a tool on the resume as it does, whatever their AI suggested', () => {
    expect(howAsks(PLOTTER, profile, undefined, WAYS)).toEqual(howAsks(PLOTTER, profile));
  });
});

describe('the how-you-work draft', () => {
  it('says what they use, how often and what for, then their example', () => {
    expect(
      howDraft(
        {
          what: ['Chart plotter', 'Radar'],
          for: ['Planning', 'Helping others'],
          often: ['Every day'],
        },
        'I set the route before we leave the harbour',
        OFFERED,
      ),
    ).toBe(
      'I use Chart plotter and Radar every day, for planning and helping others. I set the route before we leave the harbour.',
    );
  });

  it('keeps a use that starts with capitals as it is', () => {
    expect(
      howDraft(
        { what: ['Radar'], for: ['VHF calls', 'Planning'], often: ['Every day'] },
        '',
        OFFERED,
      ),
    ).toBe('I use Radar every day, for VHF calls and planning.');
  });

  it('says how they do a way of working, then how they treat it', () => {
    expect(
      howDraft({ treat: ['A habit'] }, 'I list everything, then ask what matters most', []),
    ).toBe('I list everything, then ask what matters most. It’s a habit for me.');
    expect(howDraft({ treat: ['A habit'] }, 'i list everything first', [])).toBe(
      'I list everything first. It’s a habit for me.',
    );
  });

  it('says what they do and what for, then how they treat it, then their example', () => {
    expect(
      howDraft(
        {
          what: ['Sort by deadline', 'Ask what matters most'],
          for: ['Keeping a crossing on time'],
          treat: ['A habit'],
        },
        'Last winter I moved the refit so the morning run kept going',
        [],
      ),
    ).toBe(
      'I sort by deadline and ask what matters most, for keeping a crossing on time. It’s a habit for me. Last winter I moved the refit so the morning run kept going.',
    );
    // With nothing they do tapped, their line says how, as on a card with nothing to tap.
    expect(howDraft({ treat: ['A habit'] }, 'I ask the skipper first', [])).toBe(
      'I ask the skipper first. It’s a habit for me.',
    );
  });

  it('says so plainly where they pick “Not really” for what they do, and claims nothing more', () => {
    // The SPEC's test, for a way of working: never "used", nor a thing they do they didn't tap.
    expect(howDraft({ what: [NOT_REALLY], for: ['Keeping a crossing on time'] }, '', [])).toBe(
      'I haven’t done that much yet.',
    );
    expect(
      howDraft({ what: ['Sort by deadline', NOT_REALLY], treat: ['A firm rule'] }, '', []),
    ).toBe('I haven’t done that much yet.');
    expect(howDraft({ what: [NOT_REALLY] }, 'I’m learning it on the night run', [])).toBe(
      'I haven’t done that much yet. I’m learning it on the night run.',
    );
    // As it does for how they treat it, though they tapped what they do.
    expect(howDraft({ what: ['Sort by deadline'], treat: [NOT_REALLY] }, '', [])).toBe(
      'I haven’t done that much yet.',
    );
    // "Not really" for what it's for leaves the use out, and nothing else.
    expect(
      howDraft({ what: ['Sort by deadline'], for: [NOT_REALLY], treat: ['A habit'] }, '', []),
    ).toBe('I sort by deadline. It’s a habit for me.');
  });

  it('says so plainly where they pick “Not really”, and claims nothing more', () => {
    const plainly = 'I haven’t used Chart plotter much yet.';

    expect(
      howDraft({ what: [NOT_REALLY], for: ['Planning'], often: ['Every day'] }, '', OFFERED),
    ).toBe(plainly);
    expect(
      howDraft({ what: ['Chart plotter'], for: ['Planning'], often: [NOT_REALLY] }, '', OFFERED),
    ).toBe(plainly);
    // Their own line still goes in: it's theirs.
    expect(howDraft({ what: [NOT_REALLY] }, 'I’ve read the manual', OFFERED)).toBe(
      `${plainly} I’ve read the manual.`,
    );
    // A way of working is something done, not used.
    expect(howDraft({ treat: [NOT_REALLY] }, '', [])).toBe('I haven’t done that much yet.');
    // "Not really" for what it's for leaves the use out, and nothing else.
    expect(
      howDraft({ what: ['Radar'], for: [NOT_REALLY], often: ['Most weeks'] }, '', OFFERED),
    ).toBe('I use Radar most weeks.');
  });

  it('writes nothing where nothing was tapped or said', () => {
    expect(howDraft({ what: [], for: [], often: [] }, '', OFFERED)).toBe('');
    expect(howDraft({}, '  ', [])).toBe('');
  });
});

describe('a line as a sentence of its own in a draft', () => {
  it('ends with a stop and starts with a capital where its first word is typed small, but keeps a word with a capital in it', () => {
    expect(sentence('mostly because it’s quick')).toBe('Mostly because it’s quick.');
    expect(sentence('it’s quick!')).toBe('It’s quick!');
    expect(sentence('été chargé à bord')).toBe('Été chargé à bord.');
    expect(sentence('iPhone first, then the laptop')).toBe('iPhone first, then the laptop.');
    expect(sentence('eBay listings')).toBe('eBay listings.');
    expect(sentence('3 crossings a night')).toBe('3 crossings a night.');
    expect(sentence('I list everything')).toBe('I list everything.');
  });
});
