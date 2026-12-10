import { describe, expect, it } from 'vitest';
import { ApplicationRecord } from './record';
import { toldTo } from './told';

/* What the person told a company before, from made-up records of their applications. */

const PAGE = 'https://job-boards.greenhouse.io/harbourferries/jobs/7';

const record = (id: string, kept: Partial<ApplicationRecord>) =>
  ApplicationRecord.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/harbourferries/jobs/${id}`,
    title: `Fleet Planner ${id}`,
    by: 'agent',
    ...kept,
  });

const HERE = { name: 'Harbour Ferries', names: ['Harbour Ferries', 'harbourferries'] };

describe('what they told a company before', () => {
  it('is each application sent there, the latest first, with the answers it held', () => {
    const answers = [
      { question: 'Why Harbour Ferries?', answer: 'The routes.', came: { from: 'new' as const } },
    ];
    const told = toldTo(
      [
        record('1', { company: 'Harbour Ferries Ltd', sentAt: 10, answers }),
        record('2', { company: 'harbourferries', sentAt: 30, sentBy: 'person' }),
        record('3', { company: 'Harbour Ferries', title: '', sentAt: 20 }),
      ],
      HERE,
      PAGE,
    );

    expect(told).toEqual([
      { title: 'Fleet Planner 2', company: 'harbourferries', sentAt: 30, answers: [] },
      { title: 'job-boards.greenhouse.io', company: 'Harbour Ferries', sentAt: 20, answers: [] },
      {
        title: 'Fleet Planner 1',
        company: 'Harbour Ferries Ltd',
        sentAt: 10,
        answers: [{ question: 'Why Harbour Ferries?', answer: 'The routes.' }],
      },
    ]);
  });

  it('keeps the profile each went with, where its record did', () => {
    const profile = { id: 'p2', name: 'Pilotage roles' };
    const told = toldTo(
      [
        record('1', { company: 'Harbour Ferries', sentAt: 10, profile }),
        record('2', { company: 'Harbour Ferries', sentAt: 20 }),
      ],
      HERE,
      PAGE,
    );
    expect(told.map((sent) => sent.profile)).toEqual([undefined, profile]);
  });

  it('is none that wasn’t sent, was for another company or none known, or is this one', () => {
    expect(
      toldTo(
        [
          record('4', { company: 'Harbour Ferries' }),
          record('5', { company: 'Coastal Crossings', sentAt: 10 }),
          record('6', { sentAt: 10 }),
          record('7', { company: 'Harbour Ferries', sentAt: 10 }),
        ],
        HERE,
        `${PAGE}?utm_source=feed#app`,
      ),
    ).toEqual([]);
  });
});
