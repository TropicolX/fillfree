import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { asksWhatTheyEarn, asksWhenAJobBegan, hasItsEnd } from './now-or-wanted';

const field = (label: string, more: Partial<Field> = {}): Field => ({
  ...{ id: 'e1', kind: 'text', label, group: '', hint: '', value: '', options: [] },
  ...{ required: false, locked: false, limits: {} },
  ...more,
});

describe('a question about pay', () => {
  it.each([
    'Current salary',
    'What is your current salary?',
    'Current CTC',
    'Remuneration (current)',
    'Please state your present remuneration',
    'Existing salary package',
    'What salary are you on now?',
    'Salary at the moment',
    'What is your salary right now?',
    'What are you currently earning?',
    'How much do you earn?',
    'What salary are you on?',
    'What salary were you on?',
    'How much are you making?',
    'What were you being paid?',
    'What salary do you receive?',
    'How much salary did you receive?',
    'What salary are you receiving?',
    'Leaving salary',
    'Salary on leaving',
    'How much do you get paid?',
    'How much did you get paid?',
    ...['Final salary', 'Final pay', 'Final compensation', 'Ending salary'],
    'What did you make a year?',
    'What are you paid?',
    'What were you earning?',
    'What was your last salary?',
    'Previous salary',
    'Prior compensation',
    'Former salary',
    'Past salary',
    'Most recent salary',
    'Recent salary',
    'Latest salary',
    'Total compensation in your last role',
    'Salary history',
    'What is your salary?',
    'What’s your annual gross salary?',
    'What is your annual salary in GBP?',
    'What is your base salary per year?',
    'What is your annual salary before tax?',
    'What is your annual income?',
    'What are your earnings?',
    'What was your salary?',
    'What were your earnings?',
    // Words of wanting that aren't of the pay.
    'Current salary (required)',
    'Your salary (required)',
    'We’d like your salary',
    'Required: your current salary',
    'Required current salary',
    'Current salary required',
    'What is your current salary (if you wish to share it)?',
    'Would you like to tell us your current salary?',
    'We’d like to know your current salary',
    'We’d like your current salary',
    'We also require your current salary',
    'We ask for your current salary',
    'Current salary in your preferred currency',
    'Current on-target compensation',
    'Current on target compensation',
    // What they have and what they'd like, both.
    'Current and expected salary',
    'Current / desired compensation',
    'Current salary (expected salary below)',
    'Current salary | Expected salary',
    'Salary (current) and salary (expected)',
    'Salary (current) salary (expected)',
    'Expected salary, current salary',
    'Expected salary & current salary',
    'Salary: current + expected',
    'Desired salary - current salary',
    'Expected salary vs current salary',
    'Is what you expect more than your current salary?',
    ...['or', 'versus', 'plus'].map((both) => `Expected salary ${both} current salary`),
    ...['.', ':', '?', ';'].map((stop) => `Expected salary${stop} Current salary`),
    ...['present', 'existing', 'previous', 'prior', 'former', 'last', 'past'].map(
      (then) => `Expected salary and ${then} salary`,
    ),
    ...['recent', 'most recent', 'latest'].map((then) => `Expected salary and ${then} salary`),
    'Salary history and expectations',
    'Expected salary and salary at the moment',
    'Expected salary and salary now',
    ...['as well as', 'along with', 'together with'].map(
      (both) => `Your current salary ${both} your expected salary`,
    ),
    'Your current salary, so we can match your expected salary',
    'Your current salary so we can match your expected salary',
    // Said of a job that's over, or of no job by name.
    ...['upon leaving', 'at leaving', 'when you left', 'at departure'].map(
      (then) => `Salary ${then}`,
    ),
    'What salary have you earned?',
    'What salary have you been earning?',
    'What are you on?',
    'What is your day rate?',
    'Your salary',
    'What is your current salary range?',
    'Which salary range are you in?',
  ])('asks what they have, or had: %s', (label) => {
    expect(asksWhatTheyEarn(field(label))).toBe(true);
  });

  it.each([
    'Salary',
    'Annual salary (GBP, gross)',
    'Base or basic salary',
    'Total compensation package',
    'Gross yearly pay before tax',
    'Net wage per annum',
    'Wages for this position',
    'Remuneration for the role',
    'Pay and package for this job',
    'CTC *',
    'Salary amount in EUR per year',
    'Please enter a salary figure in USD',
    'Please specify the full time salary',
    'Please state a salary',
    'Salary (required)',
    'Salary range',
    'What’s your salary range?',
    'What salary would you like to have?',
    'Pay range for this job (optional)',
    'What are you currently looking to earn?',
    'What are you currently looking to achieve in pay?',
    'What compensation are you hoping to achieve in your next role?',
    'What is your sought compensation?',
    ...['Required salary', 'Your required base salary', 'Your required annual compensation'],
    'What is your required pay?',
    'What is your requested base salary?',
    'What is your minimum annual salary request?',
    'What are your salary requests?',
    'Salary expectations',
    'What is your desired salary?',
    'Expected CTC',
    'What are your current salary expectations?',
    'What salary are you currently looking for?',
    'What compensation are you currently seeking?',
    'What’s the salary you’d like right now?',
    'Expected salary at present',
    'What is your current minimum salary requirement?',
    'What are you hoping to earn?',
    'What would you like to be paid?',
    'What would you like to earn now?',
    'What do you currently want to make?',
    'What salary do you currently require?',
    'What salary would you accept now?',
    'What is your salary expectation?',
    'What is your salary range?',
    'Final salary expectations',
    'Final salary requirements',
    'How much do you want to get paid?',
    'What salary are you on the lookout for?',
    'What salary do you hope to receive?',
    'What salary would you like to receive?',
    'What are your pay bands?',
    'What is your pay band?',
    'What are your salary goals?',
    'What are your salary needs?',
    'What is your salary preference?',
    'What is your anticipated salary?',
    'What are your salary aspirations?',
    'What was your expected salary?',
    'What is your minimum salary?',
    'What is your salary band?',
    'What is your salary requirement?',
    'What is your ideal salary?',
    'We currently pay from £45,000. What are your salary expectations?',
    'What are your current salary expectations? What would you accept now?',
    ...['desired', 'wanted', 'targeted', 'ideal', 'preferred', 'acceptable'].map(
      (liked) => `Current ${liked} salary`,
    ),
    ...['would like', 'wish for', 'hope for', 'aim for', 'are asking'].map(
      (like) => `What salary do you currently say you ${like}?`,
    ),
  ])('asks what they’d like: %s', (label) => {
    expect(asksWhatTheyEarn(field(label))).toBe(false);
  });

  it('is on a new job in a part on both', () => {
    for (const group of [
      ...['Salary and experience', 'Compensation & experience', 'Pay and experience'],
      ...['Expectations and experience', 'Expectation & experience', 'Internship'],
    ]) {
      expect(asksWhatTheyEarn(field('Salary', { group })), group).toBe(false);
    }
  });

  it('is read by its own words where those say it’s what they’d like', () => {
    for (const group of ['Current and expected salary', 'Your current job', 'What do you earn?']) {
      expect(asksWhatTheyEarn(field('Expected salary', { group })), group).toBe(false);
    }
    const last = field('Salary expectations', { group: 'A few last questions' });
    expect(asksWhatTheyEarn(last)).toBe(false);
  });

  it('goes to the person where it asks what they earn, whatever stands beside it', () => {
    const earns = 'How much do you earn?';
    expect(asksWhatTheyEarn(field(earns, { hint: 'Minimum 3 characters' }))).toBe(true);
    expect(asksWhatTheyEarn(field(earns, { group: 'Your preferences' }))).toBe(true);
  });

  it('can name any currency', () => {
    for (const label of [
      ...['Salary (CAD)', 'Salary in AUD', 'Annual salary (CHF)', 'Annual salary (INR)'],
      ...['Salary in dollars', 'Salary in euros', 'Salary in pounds'],
    ]) {
      expect(asksWhatTheyEarn(field(label)), label).toBe(false);
    }
  });

  it('is read with what its group says of pay, where its own words say nothing of it', () => {
    const amount = (group: string) => asksWhatTheyEarn(field('Amount', { group }));
    expect(asksWhatTheyEarn(field('How much?', { group: 'Desired salary' }))).toBe(false);
    expect(amount('Leaving package')).toBe(true);
    expect(amount('Salary')).toBe(false);
    expect(amount('Desired salary')).toBe(false);
    expect(amount('What is your salary?')).toBe(true);
    expect(amount('Current salary')).toBe(true);
    for (const pay of [
      ...['Salary', 'Compensation', 'Remuneration', 'Pay', 'Wage', 'Wages', 'CTC'],
    ]) {
      const asks = asksWhatTheyEarn(field(pay, { group: 'Your details' }));
      expect(asks, pay).toBe(false);
    }
  });

  it('is read with its group and its hint', () => {
    expect(asksWhatTheyEarn(field('Salary', { group: 'Your current job' }))).toBe(true);
    expect(asksWhatTheyEarn(field('Salary', { group: 'Your current package' }))).toBe(true);
    for (const group of [
      ...['Work experience', 'Employment history', 'Employment', 'Experience 2'],
      ...['Work experience:', 'Work experience (optional)', 'Work experience details'],
      ...['Your current job', 'Current employment', 'Previous employment'],
    ]) {
      for (const label of [
        ...['Salary', 'Starting salary', 'Ending salary', 'Final salary', 'Salary range'],
        ...['Pay band', 'Current salary', 'Current and expected salary'],
      ]) {
        expect(asksWhatTheyEarn(field(label, { group })), `${group}: ${label}`).toBe(true);
      }
      for (const label of [
        ...['Salary expectations', 'Desired salary', 'Salary goal'],
        ...['Salary preferences', 'Salary aspiration'],
      ]) {
        expect(asksWhatTheyEarn(field(label, { group })), `${group}: ${label}`).toBe(false);
      }
    }
    const past = field('Salary', { group: 'Work experience (minimum 3 years)' });
    expect(asksWhatTheyEarn(past)).toBe(true);
    expect(asksWhatTheyEarn(field('Salary', { hint: 'What you earn now' }))).toBe(true);
    for (const asked of [
      ...['What do you earn?', 'How much are you paid?', 'What is your salary?'],
      ...['How much do you earn?', 'What are you on?', 'What you make', 'What you’re making'],
      ...['What you receive', 'Your compensation', 'Your wages', 'Your remuneration', 'Your CTC'],
      ...['Your pay', 'What you’ve been earning', 'What you’re receiving'],
      'We’d like your salary for our records',
    ]) {
      expect(asksWhatTheyEarn(field('Salary', { group: asked })), asked).toBe(true);
      expect(asksWhatTheyEarn(field('Salary', { hint: asked })), asked).toBe(true);
    }
    const required = field('Required salary', { hint: 'Please indicate your required salary' });
    expect(asksWhatTheyEarn(required)).toBe(false);
    for (const said of ['What is your salary range?', 'Paid monthly', 'As a number, if you can']) {
      expect(asksWhatTheyEarn(field('Salary', { hint: said })), said).toBe(false);
    }
    expect(asksWhatTheyEarn(field('Expected salary', { hint: 'And your current one' }))).toBe(true);
  });
});

describe('a start date asked with its end', () => {
  const has = (labels: readonly string[], more: readonly Partial<Field>[] = []) => {
    const form = labels.map((label, i) => field(label, more[i]));
    return form.map((each) => hasItsEnd(each, form));
  };

  it('is on a job they had, though nothing else says so', () => {
    expect(
      has(['Job title', 'Start Date: (Month/Year)', 'End Date: (Month/Year)', 'Starting pay']),
    ).toEqual([false, true, false, false]);
    for (const [start, end] of [
      ...[['Start date', 'End date *'] as const, ['Starting date', 'Ending date'] as const],
      ...[['Date started', 'Date ended'] as const, ['Started', 'Ended'] as const],
      ...[['Start date', 'Finish date'] as const, ['Start date', 'Finishing date'] as const],
      ...[['Start date', 'Leaving date'] as const, ['Date started', 'Date finished'] as const],
      ...[['Start date', 'Date left'] as const, ['Start', 'To:'] as const],
      ...[['Start', 'Until'] as const, ['Start', 'End'] as const, ['Start', 'Finish'] as const],
      ...[['Started', 'Finished'] as const],
    ]) {
      expect(has([start, end]), `${start}, ${end}`).toEqual([true, false]);
    }
  });

  it('is told across the parts a date is asked in', () => {
    expect(has(['Start date month', 'Start date year', 'End date month', 'End date year'])).toEqual(
      [true, true, false, false],
    );
    const parts = ['Start date', 'Start date', 'End date', 'End date'].map((group) => ({ group }));
    expect(has(['Month', 'Year', 'Month', 'Year'], parts)).toEqual([true, true, false, false]);
    const both = { group: 'Start and end dates' };
    // The end is a past job's as well, where its heading makes it a question on a start.
    expect(has(['Start', 'End'], [both, both])).toEqual([true, true]);
    const three = ['Start date', 'End date'].flatMap((group) => [{ group }, { group }, { group }]);
    expect(has(['Month', 'Day', 'Year', 'Month', 'Day', 'Year'], three)).toEqual([
      ...[true, true, true],
      ...[false, false, false],
    ]);
    expect(
      has(['Start date month', 'Start date year', 'I currently work here', 'End date month']),
    ).toEqual([true, true, false, false]);
  });

  it('is on the job they’d take where it’s asked alone, or says so', () => {
    expect(has(['Start date'])).toEqual([false]);
    expect(has(['Start date', 'Salary', 'Name', 'End date'])).toEqual([false, false, false, false]);
    expect(has(['End date', 'Start date'])).toEqual([false, false]);
    for (const label of [
      ...['Earliest start date', 'Available to start', 'When could you start?', 'Notice period'],
      'Date available',
    ]) {
      expect(has([label, 'End date']), label).toEqual([false, false]);
    }
    for (const next of [
      ...['To what extent do you agree?', 'End-to-end sailing', 'Contract end date'],
      ...['Until when is your visa valid?', 'Trend dates', 'Date of birth'],
    ]) {
      expect(has(['Start date', next]), next).toEqual([false, false]);
    }
  });
});

describe('a question about a start date', () => {
  it.each([
    'Current job start date',
    'Current employer: start date',
    'Previous role – start date',
    'Start date of your current position',
    'Starting date at the last company',
    'Start date in most recent role',
    'Current job starting date',
    'Start date (current job)',
    'Start date: your current employer',
    'Start date - current role',
    'Education: start date',
    'Your previous employer\x27s start date',
    'Start date of your highest level of education',
    'Start date of your training & education',
    'Start date of your degree',
    'Start date of current or most recent job',
    'Start date of previous and current role',
    'Start date of current/last job',
    'What was your start date?',
    'If you have worked here before, what was your start date?',
    'What was your most recent starting date?',
    'Current job start date (preferred format MM/YYYY)',
    'Start date of your current job (earliest first)',
    'Start date of current employment',
    'Current organization start date',
    ...['present', 'prior', 'former', 'recent', 'latest'].map((then) => `${then} job start date`),
  ])('is on a job they have, or had: %s', (label) => {
    expect(asksWhenAJobBegan(field(label))).toBe(true);
  });

  it('is read with its group', () => {
    for (const group of [
      ...['Current job', 'Current or most recent job', 'Current/last employer'],
      ...['Current full-time role', 'Previous part time job'],
      ...['Current organization', 'Most recent organisation', 'Previous organisations'],
      ...['Current workplace', 'Last two workplaces', 'Current firm', 'Previous firms'],
      ...['Current (or most recent) employer', 'Your most recent (or current) job'],
      ...['Current (and previous) job', 'Last 3 jobs', 'Last three jobs', 'Past 10 roles'],
      ...['Work experience', 'Experience', 'Your previous experiences', 'Employment history'],
      ...['Education', 'Education & training', 'Your studies', 'High school', 'College'],
      ...['University', 'Degree', 'Course', 'Qualification', 'Qualifications', 'Volunteering'],
    ]) {
      expect(asksWhenAJobBegan(field('Start date', { group })), group).toBe(true);
    }
    expect(asksWhenAJobBegan(field('Start date', { group: 'The job you’d have' }))).toBe(false);
  });

  it('is on a past job in a part on those, however it’s asked', () => {
    for (const group of [
      ...['Employment', 'Work experience', 'Work experience 1', 'EDUCATION ', 'Your current job'],
      ...['My previous role', 'The last company', 'Current employer'],
      ...['Previous employment', 'Current post'],
      ...['Work experience:', 'Work experience (optional)', 'Work experience #1', 'Education *'],
      ...['Education & training', 'Education and training', 'Past jobs', 'Previous roles'],
      ...['Previous positions', 'Previous posts', 'Previous employers', 'Previous companies'],
      ...['Schools', 'Colleges', 'Universities', 'Degrees', 'Courses'],
      ...['Work experience details', 'Education detail', 'Educational background'],
      ...['Current employer information', 'Previous employer info', 'Employment background'],
      ...['Internships', 'Internship 1', 'Employer #2', 'Employer 1', 'Military service'],
      ...['Certifications', 'Licenses and certifications', 'Licences & certifications'],
      ...['Volunteer work', 'Employment record', 'Professional background'],
      ...['Academic background', 'Career background'],
      ...['Education and certifications', 'Work experience and skills', 'Experience, 2 of 3'],
      ...['Current job and notice period', 'Details of your current job', 'License 1 (licenses)'],
      ...['Tell us about your current job', 'About your previous employer', 'Certification 2'],
      ...['Work history', 'Licences'],
    ]) {
      for (const label of [
        ...['Start date (MM/YYYY)', 'Start date (required)', 'Started', 'Start *'],
        'Start date (preferred format: MM/YYYY)',
      ]) {
        expect(asksWhenAJobBegan(field(label, { group })), `${group}: ${label}`).toBe(true);
      }
    }
  });

  it('is read with a group that asks it, and with its hint', () => {
    const month = field('Month', { group: 'Start date of your current job' });
    expect(asksWhenAJobBegan(month)).toBe(true);
    expect(asksWhenAJobBegan(field('Start date', { hint: 'Your current job' }))).toBe(true);
    expect(asksWhenAJobBegan(field('Start date', { hint: 'The job you want' }))).toBe(false);
  });

  it('is on a past job there whatever its hint says', () => {
    const box = field('Start date', { group: 'Work experience', hint: 'You can give a month' });
    expect(asksWhenAJobBegan(box)).toBe(true);
  });

  it('is on the job they’d take where it says so in such a part', () => {
    for (const label of [
      ...['Start date (desired)', 'Starting date: earliest'],
      ...['Earliest date to start', 'Preferred day to start'],
      ...['When could you start?', 'When can you start?', 'When are you able to start?'],
      ...['Earliest start date', 'Available from', 'Availability', 'Notice period'],
      ...[
        'How soon could you start?',
        'How soon would you start?',
        'Soonest start date',
        'When would you like to start?',
      ],
      ...['Desired', 'Ideal', 'Preferred', 'Proposed', 'Target'].map(
        (when) => `${when} start date`,
      ),
    ]) {
      expect(asksWhenAJobBegan(field(label, { group: 'Work experience' })), label).toBe(false);
    }
  });

  it('is read by itself where its group is no such part', () => {
    for (const group of [
      ...['Availability', 'Terms of employment', 'Experience you’d bring', 'Employment type'],
      ...['', 'Education and availability', 'Education & availability', 'Employment  type'],
      ...['Availability and experience', 'Experience, availability', 'Notice and experience'],
      ...['Preferences and experience', 'Experience: your preference', 'Internship', 'Employer'],
      ...['Current postal address', 'Ballast roles'],
      ...['Employment desired', 'Desired employment', 'Available for employment'],
      ...['Future employment', 'Employment sought', 'Employment eligibility'],
      ...['Career', 'Application for employment', 'Employment application', 'Types of employment'],
    ]) {
      expect(asksWhenAJobBegan(field('Start date (MM/YYYY)', { group })), group).toBe(false);
      expect(asksWhenAJobBegan(field('Start date', { group })), group).toBe(false);
    }
  });

  it.each([
    'Start date',
    'Earliest start date',
    'When could you start?',
    'What is your current notice period?',
    'What notice do you give in your current role?',
    'When could you leave your current role and start?',
    'Start date for this position',
    'Start date (new job)',
    'Start date for the job',
    ...['Desired', 'Earliest', 'Ideal', 'Preferred', 'Proposed', 'Soonest', 'Target'].map(
      (when) => `${when} start date (after completing your degree)`,
    ),
    'What is your start date?',
    'What was your desired start date?',
    ...['available', 'possible', 'employment', 'job'].map(
      (what) => `Earliest ${what} start date after university`,
    ),
  ])('is on the job they’d take: %s', (label) => {
    expect(asksWhenAJobBegan(field(label))).toBe(false);
  });
});
