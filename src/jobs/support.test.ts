import { describe, expect, it } from 'vitest';
import { supportIn } from './support';

/** What a posting with one part of these lines says. */
const said = (...lines: string[]) => supportIn('Fleet Planner', [{ headings: [], lines }]);

describe('a visa', () => {
  it.each([
    'We sponsor visas.',
    '✅ We can sponsor visas',
    'Visa sponsorship available',
    'Sponsorship is available for this role.',
    'We are open to sponsoring H-1B transfers.',
    'We can support a work permit for this role.',
    'Relocation and visa support is provided if required.',
    'If you don’t have the right to work here, that’s fine: visa costs are on us.',
    'Work authorisation is preferred but not required, and we can sponsor a visa.',
    'We can sponsor visas but we aren’t able to support working from abroad.',
  ])('is sponsored: “%s”', (line) => {
    expect(said(line)).toMatchObject({ visa: 'yes' });
  });

  it.each([
    'We do not sponsor visas.',
    'We’re unable to offer sponsorship at this time.',
    'Visa sponsorship is not available for this position.',
    'You must be authorised to work in Sweden without sponsorship, now or in the future.',
    'Sponsorship of new applicants for employment authorization isn’t something we can do.',
    'You must already have the right to work in Norway.',
    'We can only consider people who are currently eligible to work in the EU.',
    'Must be a U.S. Citizen.',
    'This role is limited to US citizens.',
    'A clearance, for which U.S. citizenship is needed by the government.',
    'Citizenship required',
    '• US Citizen or permanent resident',
    'Clearance: US Citizen, able to be cleared',
    'Currently a US citizen',
  ])('isn’t: “%s”', (line) => {
    expect(said(line)).toEqual({ visa: 'no' });
  });

  it.each([
    'Applicants must be authorised to work in the country they apply in.',
    'You have the right to work in the UK.',
    'Certification sponsorship, with training',
    'You’ll have executive sponsorship and a budget.',
    'Ask us about sponsorship.',
    'We don’t offer sponsorship for an export licence.',
    'A company-sponsored savings plan',
    'We support Visa and Mastercard payments.',
    'We don’t support Mastercard or Visa yet.',
    'We never discriminate on citizenship, and none is required.',
    'We make the web a first-class citizen.',
  ])('isn’t said of: “%s”', (line) => {
    expect(said(line)).toEqual({});
  });

  it('is sponsored where one line says so and another says not for every role', () => {
    const lines = ['We do sponsor visas.', 'We can’t sponsor visas for every role.'];
    expect(said(...lines)).toEqual({ visa: 'yes' });
    expect(said(...lines.toReversed())).toEqual({ visa: 'yes' });
  });

  it('is read from the title too, and a sentence at a time', () => {
    expect(supportIn('Fleet Planner (visa sponsorship available)', [])).toEqual({ visa: 'yes' });
    expect(said('We don’t mind where you trained. We sponsor visas.')).toEqual({ visa: 'yes' });
    expect(said('No agencies • Visa sponsorship')).toEqual({ visa: 'yes' });
  });
});

describe('a move', () => {
  it.each([
    'Relocation support',
    'A relocation package, if you need one',
    'We can help you relocate to Ystad.',
    'On site in Ystad (we’ll relocate you from anywhere)',
    'Health insurance, and a stipend for relocating',
  ])('is helped with: “%s”', (line) => {
    expect(said(line)).toEqual({ relocation: true });
  });

  it.each([
    'You’re in Ystad, or willing to relocate.',
    'Relocation is not covered.',
    'We do not support relocation at this time.',
    'Now and then, relocation to a customer’s site to support them.',
    'Relocation required',
  ])('isn’t: “%s”', (line) => {
    expect(said(line)).toEqual({});
  });
});
