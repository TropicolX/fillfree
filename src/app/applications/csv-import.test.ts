import { describe, expect, it } from 'vitest';
import { MOST_NOTES } from '../../tracker/record';
import {
  applicationsIn,
  columnsFor,
  countLine,
  importedWords,
  importWords,
  keyOf,
  otherColumns,
  stageFor,
  stageNamed,
  stageValues,
} from './csv-import';

/** Noon on 13 December 2026, in the device's own time. */
const NOW = new Date(2026, 11, 13, 12).getTime();

describe('the columns of a CSV to import', () => {
  it('compares names without case, accents, spacing or punctuation', () => {
    expect(keyOf('  Company Name \n')).toBe('company name');
    expect(keyOf('Date_Applied')).toBe('date applied');
    expect(keyOf('Organisation (Employer)')).toBe('organisation employer');
    expect(keyOf('Établissement')).toBe('etablissement');
  });

  it('chooses each part’s column by the names it goes by, a column for one part at most', () => {
    expect(
      columnsFor([
        'Company Name ',
        'Job Link   ',
        'Job Title',
        'Date Applied',
        'Location',
        'Notes',
      ]),
    ).toEqual({ title: 2, company: 0, applied: 3, link: 1, notes: 5 });
    expect(columnsFor(['Position', 'Employer', 'URL', 'Comments'])).toEqual({
      title: 0,
      company: 1,
      link: 2,
      notes: 3,
    });
    // fillfree's own CSV.
    expect(
      columnsFor(['Title', 'Company', 'Stage', 'Added on', 'Applied on', 'Link', 'Notes']),
    ).toEqual({ title: 0, company: 1, stage: 2, applied: 4, link: 5, notes: 6 });
    expect(columnsFor(['Position', 'Application Status', 'Company'])).toEqual({
      title: 0,
      stage: 1,
      company: 2,
    });
  });

  it('takes a first column called "Name" as the title only where no other is', () => {
    expect(columnsFor(['Name', 'Company', 'Status'])).toEqual({ title: 0, company: 1, stage: 2 });
    expect(columnsFor(['Name', 'Role'])).toEqual({ title: 1 });
    expect(columnsFor(['Company', 'Name'])).toEqual({ company: 0 });
    expect(columnsFor(['Location', 'Salary'])).toEqual({});
  });
});

describe('the stages in a CSV to import', () => {
  it('knows the stages trackers and sheet templates name, case and spacing aside', () => {
    expect(stageNamed('Wishlist')).toBe('saved');
    expect(stageNamed(' NOT STARTED ')).toBe('saved');
    expect(stageNamed('Applied')).toBe('applied');
    expect(stageNamed('No response')).toBe('applied');
    expect(stageNamed('Phone screen')).toBe('screening');
    expect(stageNamed('Interview scheduled')).toBe('interviewing');
    expect(stageNamed('Interviewed')).toBe('interviewing');
    expect(stageNamed('Final round')).toBe('interviewing');
    expect(stageNamed('Offer received')).toBe('offer');
    expect(stageNamed('Not selected')).toBe('rejected');
    expect(stageNamed('I withdrew')).toBe('withdrawn');
    // fillfree's own CSV.
    expect(
      ['Saved', 'Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'].map(
        stageNamed,
      ),
    ).toEqual(['saved', 'applied', 'screening', 'interviewing', 'offer', 'rejected', 'withdrawn']);
  });

  it('puts a value it doesn’t know, or none, at Applied until it’s chosen', () => {
    expect(stageNamed('Maybe later')).toBeUndefined();
    expect(stageFor(keyOf('Maybe later'))).toBe('applied');
    expect(stageFor('')).toBe('applied');
  });

  it('lists each value once, in the order of its stage, then the most rows first', () => {
    const table = {
      columns: ['Title', 'Status'],
      rows: [
        ['Deck Officer', 'Rejected'],
        ['Purser', 'applied'],
        ['Steward', 'Maybe later'],
        ['Pilot', 'Applied '],
        ['', 'Offer'],
        ['Boatswain', ''],
        ['Navigator', 'Wishlist'],
        ['Rigger', 'No response'],
        ['Cook', 'No response'],
        ['Mate', 'No response'],
      ],
    };

    expect(stageValues(table, { title: 0, stage: 1 })).toEqual([
      { written: 'Wishlist', key: 'wishlist', rows: 1 },
      // The way it's first written, and rows without a title not counted.
      { written: 'No response', key: 'no response', rows: 3 },
      { written: 'applied', key: 'applied', rows: 2 },
      { written: 'Maybe later', key: 'maybe later', rows: 1 },
      { written: '', key: '', rows: 1 },
      { written: 'Rejected', key: 'rejected', rows: 1 },
    ]);
    expect(stageValues(table, { title: 0 })).toEqual([]);
    expect(stageValues(table, { stage: 1 })).toEqual([]);
  });
});

describe('the applications a CSV gives', () => {
  const table = {
    columns: ['Title', 'Company', 'Applied on', 'Link', 'Notes', 'Location'],
    rows: [
      [
        ' Deck Officer ',
        'Island Lines',
        '2026-12-03',
        'careers.example.com/deck',
        'Met them\nat the fair.',
        'Port',
      ],
      ['', 'Harbourline', '2026-12-01', '', '', ''],
      ['Purser', '', '2026-12-13', 'not a link', '', ''],
      ['Steward', 'Brightwater Ports', '2026-12-20', '', '', ''],
    ],
  };
  const columns = { title: 0, company: 1, applied: 2, link: 3, notes: 4 };

  it('makes each titled row an application at the stage chosen, counting those with no title', () => {
    const { applications, untitled } = applicationsIn(
      table,
      { columns, stages: {}, stage: 'applied', order: 'day', others: false },
      NOW,
    );

    expect(untitled).toBe(1);
    expect(applications).toEqual([
      {
        title: 'Deck Officer',
        company: 'Island Lines',
        address: 'https://careers.example.com/deck',
        stage: 'applied',
        sentAt: new Date(2026, 11, 3, 12).getTime(),
        notes: 'Met them\nat the fair.',
      },
      // Applied today: sent now. A link that isn't a web address goes to the notes.
      { title: 'Purser', stage: 'applied', sentAt: NOW, notes: 'Link: not a link' },
      // A day after today isn't a day it was sent.
      { title: 'Steward', company: 'Brightwater Ports', stage: 'applied' },
    ]);
  });

  it('gives no day of sending to applications at Saved, nor where no column gives one', () => {
    const saved = applicationsIn(
      table,
      { columns, stages: {}, stage: 'saved', order: 'day', others: false },
      NOW,
    ).applications;
    expect(saved.map(({ sentAt }) => sentAt)).toEqual([undefined, undefined, undefined]);

    const noDays = applicationsIn(
      table,
      { columns: { title: 0 }, stages: {}, stage: 'offer', order: 'day', others: false },
      NOW,
    );
    expect(noDays.applications[0]).toEqual({ title: 'Deck Officer', stage: 'offer' });
  });

  it('adds the columns no part takes to the notes, a line each by its name, empty ones left out', () => {
    const wide = {
      columns: ['Title', 'Notes', 'Location', 'Salary', 'Column 5'],
      rows: [
        ['Deck Officer', 'Met them\nat the fair.', 'Port', '', 'Night rotations'],
        ['Purser', '', 'Harbour', '', ''],
        ['', '', '', 'Unpaid', ''],
      ],
    };
    const columns = { title: 0, notes: 1 };
    const choices = { columns, stages: {}, stage: 'applied', order: 'day' } as const;

    expect(otherColumns(wide, columns)).toEqual([2, 4]);
    expect(
      applicationsIn(wide, { ...choices, others: true }, NOW).applications.map(
        ({ notes }) => notes,
      ),
    ).toEqual([
      'Met them\nat the fair.\nLocation: Port\nColumn 5: Night rotations',
      'Location: Harbour',
    ]);
    expect(
      applicationsIn(wide, { ...choices, others: false }, NOW).applications.map(
        ({ notes }) => notes,
      ),
    ).toEqual(['Met them\nat the fair.', undefined]);
  });

  it('takes no column as another where none is chosen for the title', () => {
    expect(otherColumns({ columns: ['Role', 'Location'], rows: [['Purser', 'Port']] }, {})).toEqual(
      [],
    );
  });

  it('stops the notes where the record stops them', () => {
    const long = {
      columns: ['Title', 'Notes', 'Location'],
      rows: [['Purser', 'n'.repeat(MOST_NOTES), 'Port']],
    };
    const [made] = applicationsIn(
      long,
      { columns: { title: 0, notes: 1 }, stages: {}, stage: 'saved', order: 'day', others: true },
      NOW,
    ).applications;
    expect(made?.notes).toHaveLength(MOST_NOTES);
  });

  it('stops a title and a company where the record stops them', () => {
    const long = { columns: ['Title', 'Company'], rows: [['t'.repeat(400), 'c'.repeat(400)]] };
    const [made] = applicationsIn(
      long,
      {
        columns: { title: 0, company: 1 },
        stages: {},
        stage: 'saved',
        order: 'day',
        others: false,
      },
      NOW,
    ).applications;
    expect(made?.title).toHaveLength(300);
    expect(made?.company).toHaveLength(300);
  });
});

describe('the stages of the applications a CSV gives', () => {
  const table = {
    columns: ['Title', 'Status'],
    rows: [
      ['Deck Officer', 'Interview 2'],
      ['Purser', 'maybe later'],
      ['Steward', 'Maybe later'],
      ['Pilot', ''],
    ],
  };

  it('puts each at the stage its value goes to, chosen or named, not the stage for all', () => {
    const { applications } = applicationsIn(
      table,
      {
        columns: { title: 0, stage: 1 },
        stages: { 'maybe later': 'saved' },
        stage: 'offer',
        order: 'day',
        others: false,
      },
      NOW,
    );

    expect(applications.map(({ stage }) => stage)).toEqual([
      'interviewing',
      'saved',
      'saved',
      'applied',
    ]);
  });

  it('puts every one at the stage for all where no column is chosen for it', () => {
    const { applications } = applicationsIn(
      table,
      {
        columns: { title: 0 },
        stages: { 'maybe later': 'saved' },
        stage: 'offer',
        order: 'day',
        others: false,
      },
      NOW,
    );

    expect(applications.map(({ stage }) => stage)).toEqual(['offer', 'offer', 'offer', 'offer']);
  });
});

describe('what the import sheet says', () => {
  it('says how many it adds and what it leaves out, or the column it needs', () => {
    expect(countLine({ adding: 43, already: 3, untitled: 2, titled: true })).toBe(
      '43 to add. Left out: 3 already in your applications, 2 with no job title.',
    );
    expect(countLine({ adding: 1, already: 0, untitled: 0, titled: true })).toBe('1 to add.');
    expect(countLine({ adding: 0, already: 48, untitled: 0, titled: true })).toBe(
      'Nothing to add. Left out: 48 already in your applications.',
    );
    expect(countLine({ adding: 0, already: 0, untitled: 5, titled: false })).toBe(
      'Choose the column with each job’s title.',
    );
  });

  it('names how many its button imports, and how many were imported', () => {
    expect(importWords(43)).toBe('Import 43 applications');
    expect(importWords(1)).toBe('Import 1 application');
    expect(importWords(0)).toBe('Import applications');
    expect(importWords(1200)).toBe('Import 1,200 applications');
    expect(importedWords(1)).toBe('Imported 1 application.');
    expect(importedWords(43)).toBe('Imported 43 applications.');
  });
});
