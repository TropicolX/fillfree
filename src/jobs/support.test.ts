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
    'Visa sponsorship provided - no relocation package',
    'Visa sponsorship is available, no matter where you are.',
    'We sponsor visas, and there is no need to already be in Sweden.',
    'We sponsor visas and don’t mind where you trained.',
    'No matter where you live, we sponsor visas.',
    'You don’t need to be in Sweden: we sponsor visas.',
    'If you’re not in Sweden yet, we can sponsor your visa.',
    'US citizenship/visa not required, we will sponsor you',
    'US citizenship or a work permit is not required: we’ll sponsor you',
    'US citizenship or a visa isn’t needed, as we sponsor',
  ])('is sponsored: “%s”', (line) => {
    expect(said(line)).toMatchObject({ visa: 'yes' });
  });

  it.each([
    'We do not sponsor visas.',
    'We’re unable to offer sponsorship at this time.',
    'Visa sponsorship is not available for this position.',
    'You must be authorised to work in Sweden without sponsorship, now or in the future.',
    'Sponsorship of new applicants for employment authorization isn’t something we can do.',
    'Visa sponsorship: no',
    'Visa sponsorship is something we aren’t able to offer yet.',
    'We do not, now or in the future, sponsor visas.',
    'You must not need to be sponsored for a visa.',
    'You must already have the right to work in Norway.',
    'We can only consider people who are currently eligible to work in the EU.',
    'Must be a U.S. Citizen.',
    'This role is limited to US citizens.',
    'A clearance, for which U.S. citizenship is needed by the government.',
    'Citizenship required',
    '• US Citizen or permanent resident',
    'Clearance: US Citizen, able to be cleared',
    'Currently a US citizen',
    'Visa: US citizen/visa only',
    'US citizens, screening not required',
    'US citizenship is required while a drug test is not necessary',
    'US citizenship, and screening is not required',
    'US citizen (a drug test is not required)',
    'US citizen – screening not required',
    'US citizens only - screening not required',
    'US citizens & screening not required',
    'US Citizen: clearance not required',
    'US citizens only: screening not required',
    'US citizens only / drug test not required',
    'US citizens/drug test not required',
    'US Citizen or Green Card holder: sponsorship not needed',
    'No sponsorship, US citizenship required',
    'No exceptions: US citizenship is required',
    'US citizenship and a drug test that’s not mandatory',
    'US citizens and those with a green card; a clearance isn’t needed',
    'US citizenship not required, but we can’t sponsor visas',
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
    'Visa: US citizenship/visa not required',
    'US citizenship or a green card is not needed.',
    'US Citizenship: not a requirement',
    'US citizenship - not required',
    'US citizenship/permanent residency: not required',
    'US citizenship status isn’t a requirement',
    'US citizenship – not required',
    'US citizenship or residency are not needed',
    'US citizenship or a work permit aren’t mandatory',
    'United States citizenship isn’t necessary.',
    'No US citizenship is needed.',
    'No United States citizenship required',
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

describe('both', () => {
  it('are each read by the “no” said of them', () => {
    const free = 'Visa sponsorship and relocation support are available, with no cost to you.';
    expect(said(free)).toEqual({ visa: 'yes', relocation: true });
    expect(said('We offer relocation support, but we can’t sponsor visas.')).toEqual({
      visa: 'no',
      relocation: true,
    });
  });
});

describe('a move', () => {
  it.each([
    'Relocation support',
    'A relocation package, if you need one',
    'We can help you relocate to Ystad.',
    'On site in Ystad (we’ll relocate you from anywhere)',
    'Health insurance, and a stipend for relocating',
    'Relocation support, with no strings attached',
  ])('is helped with: “%s”', (line) => {
    expect(said(line)).toEqual({ relocation: true });
  });

  it.each([
    'You’re in Ystad, or willing to relocate.',
    'Relocation is not covered.',
    'We do not support relocation at this time.',
    'Now and then, relocation to a customer’s site to support them.',
    'Relocation required',
    'We offer competitive pay and require relocation.',
    'Relocation is required, and the benefits are good.',
    'No relocation assistance',
  ])('isn’t: “%s”', (line) => {
    expect(said(line)).toEqual({});
  });
});
