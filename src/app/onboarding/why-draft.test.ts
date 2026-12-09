import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../../ai/scripted-provider';
import { checkedDraft, historyOf, WHY_SYSTEM, whyDraftTask } from './why-draft';

describe('the person’s AI writing the why card’s answer', () => {
  it('is asked with only what they picked and wrote, as a light task', async () => {
    const provider = scriptedProvider([{ text: 'Room to grow, with a strong team.' }]);
    const task = whyDraftTask({
      taps: ['team', 'growth', 'not-a-chip'],
      line: '  a team that ships weekly ',
    });
    expect(task.needs).toEqual({ inputTokens: 800 });
    const answer = await task.run(provider);
    expect(answer.value).toBe('Room to grow, with a strong team.');
    const [request] = provider.requests;
    // No cap: a thinking model counts its thinking against one.
    expect(request?.maxOutputTokens).toBeUndefined();
    expect(request?.messages).toEqual([
      { role: 'system', content: WHY_SYSTEM },
      {
        role: 'user',
        content:
          'They picked: room to grow; a strong team.\nIn their own words: a team that ships weekly\nWrite the answer.',
      },
    ]);
  });

  it('is told what their mission or impact is about, where the follow-up says it', async () => {
    const provider = scriptedProvider([{ text: 'Health care, mostly.' }]);
    await whyDraftTask({ taps: ['mission', 'about:health'], line: '' }).run(provider);
    expect(provider.requests[0]?.messages[1]?.content).toBe(
      'They picked: a mission I believe in.\nWhat their mission or impact is about: health care.\nThey wrote nothing of their own.\nWrite the answer.',
    );
  });

  it('is given their work and the job, so the answer can say where a want comes from', async () => {
    const provider = scriptedProvider([{ text: 'Room to grow.' }]);
    await whyDraftTask({
      taps: ['growth'],
      line: '',
      history: 'Line cook at Harbor Diner, 2019 to now: ran the grill on weekends.',
      job: 'Kitchen Manager',
    }).run(provider);
    expect(provider.requests[0]?.messages[1]?.content).toBe(
      "They picked: room to grow.\nThey wrote nothing of their own.\nTheir work history: Line cook at Harbor Diner, 2019 to now: ran the grill on weekends.\nThe job they're applying for: Kitchen Manager.\nWrite the answer.",
    );
  });

  it('is given the posting as page text, and the employer, where the form has them', async () => {
    const provider = scriptedProvider([{ text: 'Room to grow.' }]);
    await whyDraftTask({
      taps: ['growth'],
      line: '',
      job: 'Kitchen Manager',
      company: 'Harbor Diner',
      posting: 'Head chefs rotate every season.',
    }).run(provider);
    const [system, user] = provider.requests[0]?.messages ?? [];
    expect(system?.content.startsWith(WHY_SYSTEM)).toBe(true);
    expect(user?.content).toContain('<page_content source="job posting">');
    expect(user?.content).toContain('Head chefs rotate every season.');
    expect(user?.content).toContain(
      "The job they're applying for: Kitchen Manager at Harbor Diner. Its posting is below.",
    );
  });

  it('says so when they picked or wrote nothing', async () => {
    const provider = scriptedProvider([{ text: 'Flexibility.' }]);
    await whyDraftTask({ taps: [], line: 'flexible hours' }).run(provider);
    await expect(
      whyDraftTask({ taps: ['flexibility'], line: '' }).run(scriptedProvider([{ text: 'x' }])),
    ).resolves.toMatchObject({ value: 'x' });
    expect(provider.requests[0]?.messages[1]?.content).toBe(
      'They picked nothing from the list.\nIn their own words: flexible hours\nWrite the answer.',
    );
  });
});

describe('a draft from the person’s AI, as the card takes it', () => {
  it('is trimmed, with any quotes round it taken off', () => {
    expect(checkedDraft('  “Room to grow, with a strong team.”  ')).toEqual({
      about: 'Room to grow, with a strong team.',
    });
    expect(checkedDraft('"Remote work, and people to lead."')).toEqual({
      about: 'Remote work, and people to lead.',
    });
  });

  it('keeps the line tying a want to this job apart, wherever the AI put it', () => {
    expect(
      checkedDraft(
        'I want to run the kitchen one day.\n\nFor this job: the head chef role rotates, which is that chance.',
      ),
    ).toEqual({
      about: 'I want to run the kitchen one day.',
      forJob: 'The head chef role rotates, which is that chance.',
    });
    expect(checkedDraft('I want to cook. for this job: you cook.')).toEqual({
      about: 'I want to cook.',
      forJob: 'You cook.',
    });
    // A line for the job with nothing of theirs before it is no draft.
    expect(checkedDraft('For this job: you cook.')).toBeUndefined();
  });

  it('is none when it says nothing, or runs too long for the box', () => {
    expect(checkedDraft('   ')).toBeUndefined();
    expect(checkedDraft('""')).toBeUndefined();
    expect(checkedDraft('word '.repeat(150))).toBeUndefined();
    // Three sentences of about 70 words fit.
    expect(checkedDraft('word '.repeat(90))).toEqual({ about: 'word '.repeat(90).trim() });
  });
});

describe('their work, as the why card’s answer may draw on it', () => {
  const role = (
    title: string,
    start: string,
    end: string | null,
    highlights: string[],
    current = false,
  ) => ({
    id: title,
    company: 'Harbor Diner',
    title,
    location: '',
    start,
    end,
    current,
    summary: '',
    highlights,
  });

  it('is the two latest roles, each with its years and up to two of its points', () => {
    expect(
      historyOf([
        role('Dishwasher', '2014', '2016', ['Kept the line stocked.']),
        role(
          'Line cook',
          '2019',
          null,
          ['Ran the grill on weekends.', 'Trained new cooks;', 'Third.'],
          true,
        ),
        role('Prep cook', '2016', '2019', []),
      ]),
    ).toBe(
      'Line cook at Harbor Diner, 2019 to now: Ran the grill on weekends; Trained new cooks. Prep cook at Harbor Diner, 2016 to 2019.',
    );
  });

  it('cuts a long point where a clause ends, never inside a bracket or a word', () => {
    const long =
      'Wrote the menus, prep lists and allergy cards for the lunch, dinner and weekend brunch services across 12 kitchens (Lisbon, Porto, Faro, Braga, Coimbra and more), every season.';
    expect(historyOf([role('Line cook', '2019', null, [long], true)])).toBe(
      'Line cook at Harbor Diner, 2019 to now: Wrote the menus, prep lists and allergy cards for the lunch, dinner and weekend brunch services across 12 kitchens.',
    );
  });

  it('is nothing with no roles', () => {
    expect(historyOf([])).toBe('');
  });
});
