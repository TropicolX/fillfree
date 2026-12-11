import { describe, expect, it } from 'vitest';
import { certificationOf, certificationsOf, projectOf } from './projects';

const block = (heading: string, link = '') => ({
  heading,
  subtitle: '',
  place: '',
  link,
  range: undefined,
  datesUnclear: false,
  highlights: [],
});

describe('reading a project', () => {
  it('takes its name, what it is and its link from the heading', () => {
    expect(
      projectOf(block('Route Planner — a tool for dispatchers · github.com/kofi/routes')),
    ).toEqual({
      name: 'Route Planner',
      url: 'github.com/kofi/routes',
      summary: 'a tool for dispatchers',
    });
    expect(projectOf(block('Route Planner — a tool — for dispatchers'))).toMatchObject({
      name: 'Route Planner',
      summary: 'a tool — for dispatchers',
    });
    expect(projectOf(block('Route Planner', 'github.com/kofi/routes'))).toEqual({
      name: 'Route Planner',
      url: 'github.com/kofi/routes',
      summary: '',
    });
    expect(projectOf(block('Chess club website'))).toEqual({
      name: 'Chess club website',
      url: '',
      summary: '',
    });
  });

  it('takes the part before a bar for its name, and what it is made with for what it is', () => {
    expect(projectOf(block('Tide Tables | Swift, SwiftUI'))).toEqual({
      name: 'Tide Tables',
      url: '',
      summary: 'Swift, SwiftUI',
    });
    // A name that is its own address keeps it, as its name and its link.
    expect(projectOf(block('tidetables.app | Swift'))).toEqual({
      name: 'tidetables.app',
      url: 'tidetables.app',
      summary: 'Swift',
    });
    expect(
      projectOf(block('Tide Tables | an almanac for sailors | github.com/kofi/tides')),
    ).toEqual({
      name: 'Tide Tables',
      url: 'github.com/kofi/tides',
      summary: 'an almanac for sailors',
    });
  });

  it('splits at a dash or a colon as before when a bar only sets its link apart', () => {
    for (const heading of [
      'Route Planner — a tool for dispatchers | github.com/kofi/routes',
      'Route Planner: a tool for dispatchers | github.com/kofi/routes',
    ]) {
      expect(projectOf(block(heading))).toEqual({
        name: 'Route Planner',
        url: 'github.com/kofi/routes',
        summary: 'a tool for dispatchers',
      });
    }
  });
});

describe('reading a certification', () => {
  it('finds the issuer in brackets, after the last comma, or after a dash, and the date at the end', () => {
    expect(
      certificationOf('AWS Certified Solutions Architect – Associate, Amazon Web Services, 2023'),
    ).toEqual({
      name: 'AWS Certified Solutions Architect – Associate',
      issuer: 'Amazon Web Services',
      date: '2023',
      url: '',
      credentialId: '',
    });
    expect(certificationOf('Google UX Design Certificate (Coursera), 2022')).toMatchObject({
      name: 'Google UX Design Certificate',
      issuer: 'Coursera',
      date: '2022',
    });
    expect(certificationOf('PMP — Project Management Institute — 2021')).toMatchObject({
      name: 'PMP',
      issuer: 'Project Management Institute',
      date: '2021',
    });
    for (const mark of ['•', '●', '➢', '\uF0B7']) {
      expect(
        certificationOf(`${mark} First Aid at Work, St John Ambulance, March 2024`),
      ).toMatchObject({ name: 'First Aid at Work', issuer: 'St John Ambulance', date: '2024-03' });
    }
  });

  // A column gap is a tab or a run of spaces, as everywhere else the reader looks for one.
  it.each(['\t', '   '])(
    'reads a date set apart by a column gap (%j), after the name or before',
    (gap) => {
      const firstAid = { name: 'First Aid at Work', issuer: 'St John Ambulance', date: '2017-10' };
      expect(
        certificationOf(`First Aid at Work, St John Ambulance${gap}October 2017`),
      ).toMatchObject(firstAid);
      expect(certificationOf(`Oct 2017${gap}First Aid at Work, St John Ambulance`)).toMatchObject(
        firstAid,
      );
      expect(certificationOf(`Food Hygiene Level 2${gap}2016`)).toMatchObject({
        name: 'Food Hygiene Level 2',
        issuer: '',
        date: '2016',
      });
      // A section of them, each its own, none taken for a date of the one above.
      expect(
        certificationsOf([
          `Oct 2017${gap}First Aid at Work, St John Ambulance`,
          `2016${gap}Food Hygiene Level 2`,
        ]),
      ).toMatchObject([firstAid, { name: 'Food Hygiene Level 2', date: '2016' }]);
    },
  );

  it('keeps a credential number and a link apart from the name', () => {
    expect(
      certificationOf(
        'Certified Scrum Master, Scrum Alliance · Credential ID 1234-5678 · scrumalliance.org/verify',
      ),
    ).toEqual({
      name: 'Certified Scrum Master',
      issuer: 'Scrum Alliance',
      date: null,
      url: 'scrumalliance.org/verify',
      credentialId: '1234-5678',
    });
  });
});

describe('reading a section of certifications', () => {
  it('reads one set out over several lines, as LinkedIn does, and its dash stays in its name', () => {
    expect(
      certificationsOf([
        'AWS Certified Developer – Associate',
        'Amazon Web Services',
        'Issued Mar 2024 · Credential ID ABC123',
        'Google UX Design Certificate',
        'Coursera',
        'Issued Jan 2022',
        'Certified Scrum Master',
        '2023',
      ]),
    ).toEqual([
      {
        name: 'AWS Certified Developer – Associate',
        issuer: 'Amazon Web Services',
        date: '2024-03',
        url: '',
        credentialId: 'ABC123',
      },
      {
        name: 'Google UX Design Certificate',
        issuer: 'Coursera',
        date: '2022-01',
        url: '',
        credentialId: '',
      },
      { name: 'Certified Scrum Master', issuer: '', date: '2023', url: '', credentialId: '' },
    ]);
  });

  it('keeps a certification whole on one line apart from the one set out below it', () => {
    expect(
      certificationsOf([
        'CPR Certified, Red Cross, 2020',
        'Certified Scrum Master',
        'Issued Jan 2023',
      ]),
    ).toMatchObject([
      { name: 'CPR Certified', issuer: 'Red Cross', date: '2020' },
      { name: 'Certified Scrum Master', issuer: '', date: '2023-01' },
    ]);
  });

  it('reads an acronym in brackets as part of the name, not the issuer', () => {
    expect(
      certificationsOf([
        'Project Management Professional (PMP)',
        'Project Management Institute',
        'Issued Jun 2021',
      ]),
    ).toMatchObject([
      {
        name: 'Project Management Professional (PMP)',
        issuer: 'Project Management Institute',
        date: '2021-06',
      },
    ]);
    expect(certificationOf('Project Management Professional (PMP), PMI, 2021')).toMatchObject({
      name: 'Project Management Professional (PMP)',
      issuer: 'PMI',
      date: '2021',
    });
  });

  it('keeps a link on a line of its own with the certification above it', () => {
    expect(
      certificationsOf(['Certified Scrum Master', 'scrumalliance.org/verify', 'Issued Jan 2023']),
    ).toEqual([
      {
        name: 'Certified Scrum Master',
        issuer: '',
        date: '2023-01',
        url: 'scrumalliance.org/verify',
        credentialId: '',
      },
    ]);
  });

  it('takes a number as a credential only when it has a digit in it', () => {
    expect(certificationOf('Commercial Driver License Class A, DMV, 2019')).toEqual({
      name: 'Commercial Driver License Class A',
      issuer: 'DMV',
      date: '2019',
      url: '',
      credentialId: '',
    });
    expect(certificationOf('CompTIA Security+ · Credential verified').credentialId).toBe('');
  });
});
