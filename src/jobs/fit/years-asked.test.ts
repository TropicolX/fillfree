import { describe, expect, it } from 'vitest';
import { yearsSaid } from './years-asked';

const asked = (line: string) => yearsSaid(line).map(({ says }) => says);

describe('the years of experience a line of a posting asks for', () => {
  it.each<[string, number]>([
    ['5+ years of fleet planning', 5],
    ['3-5 years at sea', 3],
    ['3 – 5 years at sea', 3],
    ['2 to 4 years in a harbour', 2],
    ['10 + years leading a crew', 10],
    ['5+ to 7 years at sea', 5],
    ['5 + to 7 + years at sea', 5],
    ['At least 15 years', 15],
    ['Previous 3 years experience required', 3],
    ['Recent 2 years of experience on a harbour crane', 2],
    ['Past 2 years experience', 2],
    ['You have worked for more than 5 years in fleet planning', 5],
    ['Must have sailed for over 2 years', 2],
    ['Applicants with a licence held for more than 3 years', 3],
    ['An applicant who has sailed for over 5 years', 5],
    ['Candidates who have sailed for over 5 years', 5],
    ['A candidate who has sailed for over 5 years', 5],
    ['2 years of education experience', 2],
    ['At least 1 year on the bridge', 1],
    ['Three to five years on the bridge', 3],
    ['You have more than 5 years at sea', 5],
    ['5 years and above at sea', 5],
    ...'one two three four five six seven eight nine ten'
      .split(' ')
      .map((word, at): [string, number] => [`At least ${word} years at sea`, at + 1]),
    // As many as people are old, where they're said to be of experience or asked for
    ['20+ years of experience', 20],
    ['16 years’ experience of sailing', 16],
    ['Experience: 25+ years', 25],
    ['• 20+ years in ship repair', 20],
    ['17 years as a purser', 17],
    ['20+ years leading crews', 20],
    ['Minimum 18 years in ship repair', 18],
    ['Minimum of 18 years in ship repair', 18],
    ['Min. 18 years in ship repair', 18],
    ['You need at least 20 years of dock planning', 20],
    ['You have more than 20 years of experience', 20],
    ['A degree in navigation with 20 years of experience', 20],
  ])('are in “%s”', (line, years) => {
    expect(asked(line)).toEqual([years]);
  });

  it.each([
    ['18 years of age', '21 years-of-age', '19 years-old', '16 years old', 'A 2 year old boat'],
    ['Must be 18 years or older', 'Visitors of 5 years and older'],
    ['Age: 3 – 9 years', 'Aged 3 to 9 years', 'Ages 3-5 years', 'Age limit is under 9 years'],
    ['Children in the 5-12 year age group', 'Children aged six weeks to three years'],
    ['Ages 6 weeks to 5 years', 'Aged 1 month to 5 years', 'Ages 2 months to 5 years'],
    ['Ages 1 week to 5 years', 'Age range: 3 years', 'Age group – 5 years', 'Age is 9 years'],
    ['Age limit 9 years', 'Age: at least 9 years', 'Age between 5 and 9 years', 'Age from 9 years'],
    ['Age: minimum 9 years', 'Age must be over 9 years', 'Age must be 9 years', 'Age of 9 years'],
  ])('aren’t how old someone is: “%s”', (...lines) => {
    expect(lines.flatMap(asked)).toEqual([]);
  });

  it('are still what’s asked beside how old someone is', () => {
    expect(asked('Must be 21 years of age with 2 years at sea')).toEqual([2]);
    expect(asked('Must be 21 years-of-age and have 2 years at sea')).toEqual([2]);
    expect(asked('Over the age of 18, with 2 years at sea')).toEqual([2]);
    expect(asked('Aged care: 2 years')).toEqual([2]);
    expect(asked('Age is no matter. 2 years at sea')).toEqual([2]);
    expect(asked('Any age; 2 years at sea')).toEqual([2]);
    expect(asked('Must be 21 years of age – 2 years at sea')).toEqual([2]);
    expect(asked('Must be of legal age and have 2 years at sea')).toEqual([2]);
    expect(asked('Experience with children of all ages, 3 years')).toEqual([3]);
    expect(asked('Experience with school-age children, minimum 2 years')).toEqual([2]);
  });

  it.each([
    'A raise after two years',
    'A medical each 2 years',
    'A new boat every 5 years',
    'The first two years are ashore',
    'No collisions in the last 3 years',
    'The training lasts 3 years',
    'The training can last 3 years',
    'Limited to 2 years',
    'Our plan for the next 5 years',
    'A certificate not older than 2 years',
    'No collisions in the past 5 years',
    'A trial period of 1 year',
    'As in the previous 2 years',
    'In your most recent 3 years',
    'Most recent 3 years only',
    'In past 3 years',
    'Over previous 3 years',
    'In your previous 3 years',
    'Up to 2 years’ leave',
    'A licence within 1 year',
    'A licence with-in one year',
    'A licence within the first two years',
    'A licence within (3) three years',
    'Sailed within the last 3 years',
    'Sailed within past 3 years',
    'What we do within the next 3 years',
    'For over 10 years, Northwind has sailed',
    'For more than ten years, we have sailed',
    'For nearly 10 years, we have sailed',
    'For almost 10 years, we have sailed',
  ])('aren’t a time for something, or since when: “%s”', (line) => {
    expect(asked(line)).toEqual([]);
  });

  it.each([
    'Two years apprenticeship as a rigger',
    '2 years of college',
    'A 4 year degree in navigation',
    'Two years of high school',
    '2 years of higher education',
    '2 years post-secondary education',
    '2 years postsecondary study',
    '1 year student teaching',
    'Two years (about 60 hours) of study at a harbour school',
    '3 years of university',
    'At least 16 years of education',
    'At least 12 years of formal education',
    'Two years of formal schooling',
    'Two years’ college',
    'Three years\x27 apprenticeship',
    'A one year contract',
    'A one year fixed term contract',
    'A one year fixed-term post',
    'A one year diploma',
    'One year only',
    'One year position',
    'A one year program',
    'A one year programme',
    'A 3 year sub authorisation',
    'A 3 year substitute licence',
    '1 year temp',
    '1 year temporary',
  ])('aren’t a course, nor how long a job is: “%s”', (line) => {
    expect(asked(line)).toEqual([]);
  });

  it('are where it’s a course or a contract that the experience is of', () => {
    expect(asked('3 years of university teaching experience')).toEqual([3]);
    expect(asked('1 year program management experience')).toEqual([1]);
    expect(asked('5 years contract negotiation at sea')).toEqual([5]);
  });

  it.each<[string, number]>([
    ['3+ years of university teaching', 3],
    ['2 years of college teacher work', 2],
    ['5 years of higher education administration', 5],
    ['4 years as a university administrator', 4],
    ['6 years university administrator', 6],
    ['3 years of education leadership', 3],
    ['1 year program management', 1],
    ['1 year contract manager', 1],
    ['2 years of college recruiting', 2],
    ['2 years as a college recruiter', 2],
    ['2 years college recruitment', 2],
    ['3 years of college coaching', 3],
    ['Held a full driving licence for more than 2 years', 2],
    ['Experience working in a kitchen for over 2 years', 2],
    ['• Have worked as a rigger for more than 5 years', 5],
    ['Having sailed for nearly 5 years', 5],
    ['Someone who has sailed for over 5 years', 5],
    ['3 years as a college coach', 3],
    ['3 years of university research', 3],
    ['3 years university researcher', 3],
    ['2 years college admissions', 2],
    ['2 years of university lecturing', 2],
    ['2 years university lecturer', 2],
  ])(
    'are where the work is in a school or on contracts, or said of nobody: “%s”',
    (line, years) => {
      expect(asked(line)).toEqual([years]);
    },
  );

  it('aren’t where the experience is only beside it', () => {
    expect(asked('4 year degree or equivalent experience')).toEqual([]);
    for (const what of ['degree', 'diploma', 'certificate', 'course', 'courses', 'coursework']) {
      expect(asked(`4 year university teaching ${what}`), what).toEqual([]);
    }
    expect(asked('4 year degree plus experience')).toEqual([]);
    expect(asked('4 year degree and experience')).toEqual([]);
    expect(asked('4 year degree with experience')).toEqual([]);
    expect(asked('4 year degree, experience at sea')).toEqual([]);
    expect(asked('(4 year degree) experience at sea')).toEqual([]);
    expect(asked('1 year diploma or equivalent experience')).toEqual([]);
    expect(asked('1 year diploma with experience')).toEqual([]);
    expect(asked('4 year college degree and 2 years of experience')).toEqual([2]);
    expect(asked('2 years of college or 1 year of experience')).toEqual([1]);
    expect(asked('2 years of college 1 year of experience')).toEqual([1]);
  });

  it.each([
    'With over 40 years of experience, Northwind sails on',
    'We have sailed for over 10 years',
    'Northwind has held its licence for over 10 years',
    'A crew with more than 40 years of experience',
    'Nearly 80 years of experience in shipping',
    'Almost 80 years of experience in shipping',
    'A crew with combined 50 years of experience',
    'With 40 years of experience, Northwind sails on',
    'Join a crew with 50 years of history',
    'Minimum 20 years, maximum 27 years',
    'Must be at least 21 years',
    'We value experience. Be 21 years',
    'Must be at least 18 years, no experience needed',
    'Must be at least 18 years; experience helps',
    'Must be at least 18 years, experience preferred',
    'Must be 18 years, previous experience preferred',
    'You must be 18 years to apply, experience preferred',
    'Must be 18 years or more, experience preferred',
    'Must be 18 years (experience preferred)',
    'Must be at least 18 years for this role, experience preferred',
    'Must be a minimum of 18 years for this role, experience preferred',
    'Must be a min. of 18 years for this role, experience preferred',
    'Must be a min of 18 years for this role, experience preferred',
    'Must be over 18 years for this role, experience preferred',
    'Experience preferred, must be 18 years',
    'You will join a team with over 40 years of experience',
    'You will join a crew with over 40 years of experience',
    'You’d join a company with over 40 years of experience',
    'You will join a firm with over 40 years of experience',
    'Must be at least 18 years, 6 months of experience helps',
    'No experience required, must be 18 years',
    'No prior sailing experience, must be 18 years',
    'Without experience, from 18 years',
    'Must be at least 18 years and have experience at sea',
    'Must be at least 18 years, having experience at sea',
    'Minimum 18 years with experience at sea',
    'Must be at least 18 years with 6 months of experience',
    'Must be at least 18 years and years of experience help',
    'Must be at least 18 years and above',
    '€ 14.01 an hour for 20 years',
    'Sailing since 75 years. Experience isn’t needed',
    'Experience isn’t needed. A pension at 65 years',
  ])('aren’t as many as people are old, or companies, unless that’s said: “%s”', (line) => {
    expect(asked(line)).toEqual([]);
  });

  it.each([
    'Must have over 20 years of experience',
    'Candidates with over 20 years of experience',
    'A candidate with over 20 years of experience',
    'Applicants must have more than 20 years of experience',
    'Applicants with more than 20 years of experience',
    'The applicant has nearly 20 years of experience',
    'You bring over 20 years of experience',
    'Someone with over 20 years of experience',
    'You are a team leader with over 20 years of experience',
    'You are a team lead with over 20 years of experience',
    'You are a team player with over 20 years of experience',
    'You are a team manager with over 20 years of experience',
    'You are a team member with over 20 years of experience',
    'You are an experienced crew leader with more than 20 years of experience',
    'We need someone with more than 20 years of experience',
    'Experience must be at least 20 years',
    'Over 20 years of experience required',
    'Over 20 years of experience needed',
    'Requires over 20 years of experience',
    'Required: over 20 years of experience',
    'This role requires more than 20 years of experience',
  ])('are as many as a company has been there where the applicant has them: “%s”', (line) => {
    expect(asked(line)).toEqual([20]);
  });

  it.each([
    'With over 40 years of experience, a licence is required',
    'Licence required, with over 40 years of experience',
    'A licence is required aboard any ferry with over 40 years of experience',
    'Licence required. With over 40 years of experience',
    'With over 40 years of experience. A licence is required',
    'We have 30 years of experience in shipping',
    'We’ve 30 years of experience in shipping',
    "We've 10 years of experience in shipping",
    'We have 10 years of experience in shipping',
    'We have over 10 years of experience in shipping',
    'We have more than 10 years of experience in shipping',
    'We have almost 10 years of experience in shipping',
    'We have nearly 10 years of experience in shipping',
    'Our company has 25 years of experience',
    'Our firm brings 25 years of experience',
    'Our crew bring 25 years of experience',
    'Our team has 50 years of combined experience',
    'You have 18 years to apply',
    'You must have 18 years to apply',
    'Northwind was founded 10 years ago',
    'We set sail a boat 1 year ago',
    'We started 8 years ago with one boat',
    'We have been in business for 10 years',
    'In operation for 10 years',
  ])('aren’t the applicant’s where the company has them: “%s”', (line) => {
    expect(asked(line)).toEqual([]);
  });

  it.each([
    'You have 20+ years building software',
    'You have 20+ years in software',
    'You’ve 20 years as a rigger',
    "You've 20 years as a rigger",
    'Must have 20+ years in construction',
    'Applicants must have 20+ years leading crews',
    'Requires 20 years as a rigger',
    'We require 20 years as a rigger',
    'We need 20 years of experience',
    'Your team has 20 years of experience',
    'We have a post for a rigger with 20 years of experience',
  ])('are the applicant’s where “you” have them: “%s”', (line) => {
    expect(asked(line)).toEqual([20]);
  });

  it('are how old someone is beside the experience asked for', () => {
    expect(asked('Must be at least 18 years with 2 years of experience')).toEqual([2]);
    expect(asked('Must be at least 18 years and have 1 year of experience')).toEqual([1]);
    expect(asked('Must be at least 18 years and have one year of experience')).toEqual([1]);
  });

  it('are told in no more time on a long line', () => {
    const began = performance.now();
    for (const piece of [
      '5 years ',
      'age 20 years ',
      '2 years (',
      'with 20 years, ',
      '7+to7 ',
      'age is ',
    ]) {
      const long = piece.repeat(100_000 / piece.length);
      yearsSaid(long);
      yearsSaid(`${long}years`);
    }
    yearsSaid(`7${' '.repeat(100_000)}`);
    expect(performance.now() - began).toBeLessThan(2000);
  });

  it('are said where the line has them', () => {
    expect(yearsSaid('You have 3 to 5 years at sea')).toEqual([{ says: 3, from: 9, to: 21 }]);
    expect(yearsSaid('5 years at sea, 2 years ashore')).toEqual([
      { says: 5, from: 0, to: 7 },
      { says: 2, from: 16, to: 23 },
    ]);
  });
});
