import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { classify, isPrivate, type Topic } from './classify';

const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: 'e1',
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const topicOf = (label: string, more: Partial<Field> = {}) => classify(field(label, more)).topic;

describe('classifying a field', () => {
  it('trusts the page’s own autocomplete token first', () => {
    const byToken = (autocomplete: string) => topicOf('Your details', { limits: { autocomplete } });

    expect(byToken('given-name')).toBe('first-name');
    expect(byToken('family-name')).toBe('last-name');
    expect(byToken('name')).toBe('full-name');
    expect(byToken('email')).toBe('email');
    expect(byToken('tel')).toBe('phone');
    expect(byToken('section-home shipping address-level2')).toBe('city');
    expect(byToken('address-level1')).toBe('region');
    expect(byToken('country-name')).toBe('country');
    expect(byToken('postal-code')).toBe('postal-code');
    expect(byToken('organization')).toBe('current-company');
    expect(byToken('organization-title')).toBe('current-title');
    expect(byToken('url')).toBe('website');
    expect(byToken('off')).toBe('unknown');
    // A token for something never guessed is never guessed.
    expect(classify(field('Date', { limits: { autocomplete: 'bday' } }))).toEqual({
      topic: 'age',
      neverGuessed: true,
    });
  });

  it('reads the fields code fills from the profile by what they ask', () => {
    const cases: [string, string][] = [
      ['First name', 'first-name'],
      ['Given name', 'first-name'],
      ['Last name', 'last-name'],
      ['Surname', 'last-name'],
      ['Full name', 'full-name'],
      ['Name', 'full-name'],
      ['Email address', 'email'],
      ['Mobile number', 'phone'],
      ['City', 'city'],
      ['Country of residence', 'country'],
      ['State / Province', 'region'],
      ['ZIP code', 'postal-code'],
      ['Street address', 'address'],
      ['LinkedIn profile', 'linkedin'],
      ['GitHub', 'github'],
      ['Portfolio', 'portfolio'],
      ['Personal website', 'website'],
      ['Current company', 'current-company'],
      ['Current job title', 'current-title'],
      ['Most recent employer', 'latest-company'],
      // Through a bracketed aside, whose words can be the ones that say it.
      ['Please provide the name of your current (or most recent) company', 'latest-company'],
      ['Current (or most recent) job title', 'latest-title'],
      ['University', 'school'],
      ['Degree', 'degree'],
      ['Field of study', 'field-of-study'],
      ['Graduation date', 'graduation-date'],
    ];
    for (const [label, topic] of cases) expect([label, topicOf(label)]).toEqual([label, topic]);
  });

  it('reads a file field as the resume or the cover letter, and no other as either', () => {
    expect(topicOf('Resume/CV', { kind: 'file' })).toBe('resume');
    expect(topicOf('Cover letter', { kind: 'file' })).toBe('cover-letter');
    expect(topicOf('Writing sample', { kind: 'file' })).toBe('unknown');
    // Letters with accents are letters.
    expect(topicOf('Upload your résumé', { kind: 'file' })).toBe('resume');
    expect(topicOf('Résumé', { kind: 'file' })).toBe('resume');
    // Its own label only its button's word, its group the question.
    expect(topicOf('Attach', { kind: 'file', group: 'Resume/CV' })).toBe('resume');
    expect(topicOf('Attach', { kind: 'file', group: 'Cover Letter' })).toBe('cover-letter');
    // A group that names both files doesn't decide for a label that says which.
    const both = 'Documents: resume and cover letter';
    expect(topicOf('Resume', { kind: 'file', group: both })).toBe('resume');
    expect(topicOf('Cover letter', { kind: 'file', group: both })).toBe('cover-letter');
    expect(topicOf('Curriculum vitae', { kind: 'file' })).toBe('resume');
  });

  it('marks every question SPEC 2.4 says is never guessed', () => {
    const cases: [string, string][] = [
      ['Are you legally authorized to work in the United States?', 'work-authorization'],
      ['Do you have the right to work in the UK?', 'work-authorization'],
      ['Will you now or in the future require sponsorship for a work visa?', 'visa-sponsorship'],
      // Its words are sponsorship's, but a yes here says none is needed.
      [
        'Are you legally authorized to work in Norway without requiring sponsorship now or in the future?',
        'work-authorization',
      ],
      ['Are you able to work in Sweden without visa sponsorship?', 'work-authorization'],
      // However "without sponsorship" is put.
      [
        'Are you legally authorized to work in Norway without requiring company sponsorship?',
        'work-authorization',
      ],
      [
        'Are you legally authorized to work in Norway without requiring H-1B sponsorship?',
        'work-authorization',
      ],
      ['Are you authorized to work in Norway without being sponsored?', 'work-authorization'],
      [
        'Can you work in Norway without needing an employer to sponsor your visa?',
        'work-authorization',
      ],
      // A sponsorship question whose own words say when "without sponsorship" applies still asks
      // for sponsorship.
      [
        'Will you now or in the future require sponsorship to work in Norway? Select No if you can work without sponsorship.',
        'visa-sponsorship',
      ],
      [
        'Will you require visa sponsorship to work in Norway, or are you able to work without sponsorship',
        'visa-sponsorship',
      ],
      // However the work is asked about.
      ['Do you have the right to work in the UK without sponsorship?', 'work-authorization'],
      ['Can you work in Norway without sponsorship?', 'work-authorization'],
      ['Can you legally work in Norway without visa sponsorship?', 'work-authorization'],
      ['Do you have authorization to work in Canada without sponsorship?', 'work-authorization'],
      [
        'Are you legally authorized for employment in Sweden without sponsorship?',
        'work-authorization',
      ],
      ['What are your salary expectations?', 'salary'],
      ['Desired compensation', 'salary'],
      ['Are you willing to relocate?', 'relocation'],
      ['When can you start?', 'start-date'],
      ['Notice period', 'start-date'],
      ['Gender', 'gender'],
      ['Are you Hispanic or Latino?', 'ethnicity'],
      ['Race / Ethnicity', 'ethnicity'],
      ['Sexual orientation', 'sexual-orientation'],
      ['Do you consider yourself part of the LGBTQ+ community?', 'lgbtq'],
      ['Are you a person of transgender experience?', 'transgender'],
      ['Pick up to two ethnicities that describe you best.', 'ethnicity'],
      ['Do you identify as a person of color?', 'ethnicity'],
      ['What is your religion or belief?', 'religion'],
      ['Pronouns', 'pronouns'],
      ['Disability status', 'disability'],
      ['Protected veteran status', 'veteran-status'],
      ['Are you at least 18 years of age?', 'age'],
      ['Date of birth', 'age'],
      ['Have you ever been convicted of a felony?', 'criminal-record'],
      ['Do you consent to a background check?', 'background-check'],
      ['Are you willing to take a drug test?', 'drug-test'],
      ['Do you hold an active security clearance?', 'security-clearance'],
      ['Are you bound by a non-compete agreement?', 'non-compete'],
      ['Did you use AI tools to help write this application?', 'ai-use'],
      ['Please explain any gaps in your employment history.', 'employment-gap'],
      ['Why are you leaving your current job?', 'reason-for-leaving'],
      ['What is your greatest weakness?', 'weakness'],
      ['Do you have any caring responsibilities we should know about?', 'health-caregiving'],
    ];
    for (const [label, topic] of cases) {
      expect([label, classify(field(label))]).toEqual([label, { topic, neverGuessed: true }]);
    }
  });

  it('checks for the never-guessed first, so a profile word in one doesn’t hide it', () => {
    expect(topicOf('Phone number for your background check')).toBe('background-check');
    expect(topicOf('Email your salary expectations')).toBe('salary');
    expect(topicOf('Phone', { limits: { autocomplete: 'bday' } })).toBe('age');
    // Asking about experience with AI is an open question; asking whether AI wrote this isn't.
    expect(topicOf('Describe your experience using AI in your work', { kind: 'longText' })).toBe(
      'question',
    );
    // A group's question counts, as a self-identification section's does.
    expect(topicOf('Yes', { kind: 'checkbox', group: 'Do you identify as transgender?' })).toBe(
      'transgender',
    );
  });

  it('keeps who a person is, their age, a record and their health theirs alone, and no other answer', () => {
    const asked = [
      'Gender',
      'Are you Hispanic/Latino?',
      'Sexual orientation',
      'Religion',
      'Pronouns',
      'Veteran status',
      'Disability status',
      'Date of birth',
      'Have you ever been convicted of a criminal offence?',
    ];
    for (const label of asked) expect([label, isPrivate(topicOf(label))]).toEqual([label, true]);
    for (const label of ['Expected salary', 'Are you legally authorised to work here?', 'Email']) {
      expect([label, isPrivate(topicOf(label))]).toEqual([label, false]);
    }
  });

  it('reads whether they have worked somewhere as a choice, never as using something', () => {
    const choice = { kind: 'select' as const };
    expect(topicOf('Have you ever worked for Harbour Ferries before?', choice)).toBe('worked-here');
    expect(topicOf('Have you previously been employed by Harbour Ferries?', choice)).toBe(
      'worked-here',
    );
    expect(topicOf('Have you worked with Harbour Ferries’ booking API?', choice)).toBe('unknown');
    // About others too, whom their resume says nothing of.
    expect(
      topicOf('Are you or any of your relatives currently employed by Harbour Ferries?', choice),
    ).toBe('unknown');
    // A sponsorship question names working somewhere too, and is never guessed.
    expect(topicOf('Will you need sponsorship to work at Harbour Ferries?', choice)).toBe(
      'visa-sponsorship',
    );
    // Asked in a box, it wants more than a yes or a no.
    expect(
      topicOf('Have you ever worked for Harbour Ferries? If so, when?', { kind: 'longText' }),
    ).toBe('question');
  });

  it('calls a question with no topic an open question, and anything else unknown', () => {
    expect(classify(field('Why do you want to work here?', { kind: 'longText' }))).toEqual({
      topic: 'question',
      neverGuessed: false,
    });
    expect(topicOf('Tell us about a project you are proud of', { kind: 'longText' })).toBe(
      'question',
    );
    expect(topicOf('Favourite colour')).toBe('unknown');
    expect(topicOf('')).toBe('unknown');
  });

  it('never reads a long answer as a profile field, and reads past a colon or a mark', () => {
    expect(topicOf('State why you want to join us', { kind: 'longText' })).toBe('question');
    expect(topicOf('Tell us about your current role', { kind: 'longText' })).toBe('question');
    expect(topicOf('Name:')).toBe('full-name');
    expect(topicOf('Full legal name')).toBe('full-name');
    expect(topicOf('Email *')).toBe('email');
  });

  it('never reads a yes or no as a profile field, and reads email and phone by their type', () => {
    expect(topicOf('Do you have a degree?', { kind: 'choice' })).toBe('unknown');
    expect(topicOf('Did you attend university?', { kind: 'checkbox' })).toBe('unknown');
    expect(topicOf('Contact', { kind: 'email' })).toBe('email');
    expect(topicOf('Best number to reach you', { kind: 'tel' })).toBe('phone');
  });

  it('reads a question that asks about a profile word as a question, not the field', () => {
    expect(topicOf('Do you have experience running email campaigns?')).toBe('question');
    // Years with GitHub Pages, never the GitHub link.
    expect(topicOf('How many years have you used GitHub Pages?')).toBe('years');
    expect(topicOf('Have you lived in this country for 5+ years?')).toBe('question');
    expect(topicOf('Do you have mobile development experience?')).toBe('question');
    // A question asking for one is still the field.
    expect(topicOf('What is your email address?')).toBe('email');
    expect(topicOf('Which university did you attend?')).toBe('school');
  });

  it('reads a years question where a number, a range or a yes answers it, never in a long answer', () => {
    const asked = 'How many years of experience do you have with radar?';
    expect(topicOf(asked)).toBe('years');
    expect(topicOf('Years of experience with radar', { kind: 'select' })).toBe('years');
    expect(topicOf('Do you have 3+ years of experience with radar?', { kind: 'choice' })).toBe(
      'years',
    );
    expect(topicOf('Years of professional experience', { kind: 'number' })).toBe('years');
    expect(topicOf(asked, { kind: 'longText' })).toBe('question');
    // One it can't tell the skill of is what it was.
    expect(topicOf('How many years of experience do you have as a deck officer?')).toBe('question');
  });

  it('reads a phone’s dial code as its own, never the country nor the phone', () => {
    expect(topicOf('Country code', { kind: 'select' })).toBe('phone-code');
    expect(topicOf('Phone country code', { kind: 'select' })).toBe('phone-code');
    expect(topicOf('Country Phone Code', { kind: 'select' })).toBe('phone-code');
    expect(topicOf('Dialling code')).toBe('phone-code');
    expect(topicOf('Code', { kind: 'select', limits: { autocomplete: 'tel-country-code' } })).toBe(
      'phone-code',
    );
    expect(
      topicOf('Country', { kind: 'select', limits: { autocomplete: 'tel-country-code' } }),
    ).toBe('phone-code');
    // Its area code and extension are still no profile value.
    expect(topicOf('Area code')).toBe('unknown');
    expect(topicOf('Phone extension')).toBe('unknown');
    expect(topicOf('Country', { kind: 'select' })).toBe('country');
    // A country named with its region is the country, and a county is a region.
    expect(topicOf('Country/Region', { kind: 'select' })).toBe('country');
    expect(topicOf('Country or region', { kind: 'select' })).toBe('country');
    expect(topicOf('County')).toBe('region');
  });

  it('reads no profile field where a label names one but asks for something else', () => {
    const unknown = [
      ['Address line 2', {}],
      ['Address 2', {}],
      ['Home address line 2', {}],
      ['Mailing address (line 2)', {}],
      ['Residential address, line 3', {}],
      ['Street', { limits: { autocomplete: 'address-line2' } }],
      ['Area code', {}],
      ['Phone extension', { kind: 'tel' }],
      ['Previous address', {}],
      ['Former last name', {}],
      ['Middle name', {}],
      ['Nickname', {}],
      ['City of birth', {}],
      ['High school', {}],
      ['Portfolio password', {}],
      ['State your reason for applying', {}],
    ] as const;
    for (const [label, more] of unknown) {
      expect([label, topicOf(label, more)]).toEqual([label, 'unknown']);
    }
    // An open question with one of those words is still a question.
    expect(topicOf('Tell us about your previous experience', { kind: 'longText' })).toBe(
      'question',
    );
    expect(topicOf('Describe a past project you led', { kind: 'longText' })).toBe('question');
    expect(topicOf('What would you do in your second week here?')).toBe('question');
    // The fields themselves still are.
    expect(topicOf('Address line 1')).toBe('address');
    expect(topicOf('State/Province')).toBe('region');
    expect(topicOf('State of residence')).toBe('region');
  });

  it('reads no profile field where a question asks what they’d like, or applied for', () => {
    const wanted = [
      'Discipline of interest',
      'Which engineering discipline interests you most?',
      'Preferred discipline',
      'Which discipline would you like to work in?',
      'Which discipline are you applying for?',
      'What degree are you interested in?',
      'First choice of discipline',
      'Preferred city',
      'Desired city',
      'The city you’d like to be based in',
      'City you want to work in',
      'Which city would you like to be based in?',
      'Which country would you prefer to work from?',
      'Which state are you applying to work in?',
    ];
    for (const label of wanted) {
      expect([label, topicOf(label, { kind: 'combobox' })]).toEqual([label, 'unknown']);
    }
    // An aside says how to answer, not what's asked.
    expect(topicOf('Degree (a master’s is preferred)')).toBe('degree');
    expect(topicOf('City [we prefer people near the harbour]')).toBe('city');
    // What is so, not what they'd like.
    expect(topicOf('Discipline', { kind: 'combobox' })).toBe('field-of-study');
    expect(topicOf('What is your discipline?')).toBe('field-of-study');
    expect(topicOf('Which country are you applying from?')).toBe('country');
    // A name or a way to reach them that they prefer is theirs all the same.
    expect(topicOf('Preferred first name')).toBe('first-name');
    expect(topicOf('What is your preferred email address?')).toBe('email');
    expect(topicOf('Preferred phone number', { kind: 'tel' })).toBe('phone');
  });

  it('reads no profile field where a question only has its words in passing', () => {
    const passing = [
      'By choosing yes I agree to be sent text messages about this job at the phone number given above',
      'This job is open to people who live within an hour of Saltmarsh, Northbay or Kestrel Bay City. Do you?',
      'If so, describe your work with vaccine delivery, gene therapy, or other cell engineering',
      'I confirm that everything I have sent with this form, my portfolio included, is true',
      'The cold store is kept at 35 degree temperatures all day. Is that fine with you?',
      'If yes, please explain. [please state N/A if it does not apply]',
      'Cell culture experience',
      'Which major retailers have you looked after?',
      'What size portfolio have you managed?',
      'To what degree do you enjoy working alone?',
      'What degree of independence suits you?',
      'Which option best describes your post-graduation plans?',
    ];
    for (const label of passing) {
      expect([label, topicOf(label, { kind: 'combobox' })]).toEqual([label, 'unknown']);
    }
    // Asked for in a longer question, the field is still read.
    const asked: [string, Topic][] = [
      ['This is a remote job. Please give us your current city and postal town.', 'city'],
      ['If you live further away than that, please give the city that you live in.', 'city'],
      ['If we should send you a parcel, what is your phone number?', 'phone'],
      ['Please add a link to your LinkedIn profile, if you have one', 'linkedin'],
      ['Se tiver, indique por favor o link do seu LinkedIn', 'linkedin'],
      ['Name of the university where you studied', 'school'],
      ['What is the highest academic degree you have completed?', 'degree'],
      ['Which major did you take?', 'field-of-study'],
      ['Major (if any)', 'field-of-study'],
      ['Cell', 'phone'],
      ['Cell number', 'phone'],
      ['Cell no.', 'phone'],
    ];
    for (const [label, topic] of asked) expect([label, topicOf(label)]).toEqual([label, topic]);
  });

  it('reads a degree’s date or marks, and a place’s licence, as neither', () => {
    const others = [
      'What year did you receive your degree?',
      'When will you finish your degree?',
      'Degree classification',
      'What was the average grade of your degree?',
      'Grade at university',
      'What state is your licence from?',
    ];
    for (const label of others) {
      expect([label, topicOf(label, { kind: 'combobox' })]).toEqual([label, 'unknown']);
    }
  });

  it('still reads a school or a degree where “when” only says to leave it out', () => {
    expect(topicOf('University (when applicable)')).toBe('school');
    expect(topicOf('When applicable, please list your university')).toBe('school');
  });

  it('reads a whole address as the address, not the city or the postcode in it', () => {
    expect(topicOf('Home address (street, city, postcode)')).toBe('address');
    expect(topicOf('Please give your full address, with city, state and zip code')).toBe('address');
    expect(topicOf('What is your address? Put the city on a line of its own.')).toBe('address');
    expect(topicOf('City, State, Zip')).toBe('city');
  });

  it('reads a graduate degree or school as one, and graduation only with a date', () => {
    expect(topicOf('Graduate degree', { kind: 'select' })).toBe('degree');
    expect(topicOf('Graduate school')).toBe('school');
    expect(topicOf('Graduation year')).toBe('graduation-date');
    expect(topicOf('Year of graduation', { kind: 'month' })).toBe('graduation-date');
    expect(topicOf('When did you graduate?', { kind: 'date' })).toBe('graduation-date');
  });

  it('never guesses a title that says a gender', () => {
    expect(
      classify(field('Title', { kind: 'select', limits: { autocomplete: 'honorific-prefix' } })),
    ).toEqual({ topic: 'gender', neverGuessed: true });
    // A title with no token is no profile field: it isn't the job title.
    expect(topicOf('Title', { kind: 'select' })).toBe('unknown');
  });

  it('never puts the person’s own details in a field about someone else', () => {
    expect(topicOf('Name', { group: 'Emergency contact' })).toBe('unknown');
    expect(topicOf('Email', { kind: 'email', group: 'Reference 1' })).toBe('unknown');
    expect(topicOf('Manager’s phone number', { kind: 'tel' })).toBe('unknown');
    expect(topicOf('Who referred you?')).toBe('unknown');
    expect(topicOf('First and last name of the colleague who told you')).toBe('unknown');
    expect(topicOf('If they work here, their first and last name')).toBe('unknown');
    expect(topicOf('Referring colleague’s first and last name')).toBe('unknown');
    expect(topicOf('Name', { group: 'Emergency contact', limits: { autocomplete: 'name' } })).toBe(
      'unknown',
    );
    // A never-guessed question about them is still never guessed.
    expect(topicOf('Date of birth', { group: 'Emergency contact' })).toBe('age');
  });

  it('never fills citizenship from where the resume says they live, and reads salary as CTC', () => {
    expect(classify(field('Country of citizenship'))).toEqual({
      topic: 'work-authorization',
      neverGuessed: true,
    });
    expect(topicOf('Nationality')).toBe('work-authorization');
    expect(topicOf('Expected CTC')).toBe('salary');
  });
});
