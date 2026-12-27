import type { FieldKind } from '../page/snapshot/fields';
import type { Topic } from './classify';
import { ASKED_IN_OTHER_LANGUAGES } from './question-set-languages';

/**
 * The questions the classifier is held to, all at once (`classify.set.test.ts`): each as a form
 * words it, the kind of field it's asked with, and the topic it must come out as. When a wording
 * is added to a topic's table the whole set runs, so a new pattern can't quietly change what an
 * old question is read as.
 *
 * It holds every question on the forms fillfree is tested on, as the page reader reads them, and
 * then each topic in the ways forms word it, in English and then in other languages
 * (`question-set-languages.ts`). All of it is in my own words.
 */
export type SetQuestion = readonly [asked: string, kind: FieldKind, topic: Topic];

const AUTHORISED = 'Are you legally authorised to work in the country this job is based in?';
const SPONSORSHIP = 'Will you now or in the future need sponsorship to work there?';
const HEARD = 'How did you hear about this job?';
const DRAWS = 'What draws you to working on the water?';

/** The Greenhouse stand-in (`e2e/sites/greenhouse/`), in the form's order. */
const GREENHOUSE: readonly SetQuestion[] = [
  ['First Name', 'text', 'first-name'],
  ['Last Name', 'text', 'last-name'],
  ['Email', 'text', 'email'],
  ['Country', 'combobox', 'country'],
  ['Phone', 'tel', 'phone'],
  ['Resume/CV', 'file', 'resume'],
  ['Cover Letter', 'file', 'cover-letter'],
  ['LinkedIn Profile', 'text', 'linkedin'],
  [AUTHORISED, 'combobox', 'work-authorization'],
  [SPONSORSHIP, 'combobox', 'visa-sponsorship'],
  // A list of the site's own places, not words to draft.
  [HEARD, 'combobox', 'how-heard'],
  [DRAWS, 'longText', 'question'],
  ['Gender', 'combobox', 'gender'],
  ['Are you Hispanic/Latino?', 'combobox', 'ethnicity'],
  ['Veteran Status', 'combobox', 'veteran-status'],
  ['Disability Status', 'combobox', 'disability'],
];

/** The Lever stand-in (`e2e/sites/lever/`), in the form's order. */
const LEVER: readonly SetQuestion[] = [
  ['Resume/CV', 'file', 'resume'],
  ['Full name', 'text', 'full-name'],
  ['Email', 'email', 'email'],
  ['Phone', 'text', 'phone'],
  ['Current location', 'text', 'location'],
  ['Current company', 'text', 'current-company'],
  ['LinkedIn URL', 'text', 'linkedin'],
  ['GitHub URL', 'text', 'github'],
  ['Portfolio URL', 'text', 'portfolio'],
  [AUTHORISED, 'choice', 'work-authorization'],
  [SPONSORSHIP, 'choice', 'visa-sponsorship'],
  ['When could you start?', 'select', 'start-date'],
  ['Which languages do you work in?', 'checkboxes', 'unknown'],
  // In a box for words it's a question a draft can answer.
  [HEARD, 'text', 'how-heard'],
  [DRAWS, 'longText', 'question'],
  ['Additional information', 'longText', 'question'],
];

/**
 * The Ashby stand-in (`e2e/sites/ashby/`), in the form's order, as the page reader reads it.
 */
const ASHBY: readonly SetQuestion[] = [
  ['Name', 'text', 'full-name'],
  ['Email', 'email', 'email'],
  ['Resume', 'file', 'resume'],
  ['LinkedIn profile', 'text', 'linkedin'],
  ['Current company', 'text', 'current-company'],
  ['Which country will you work from?', 'combobox', 'country'],
  [
    'Will you now or in the future need sponsorship to work in the United Kingdom?',
    'choice',
    'visa-sponsorship',
  ],
  // A yes or no about the job itself: no topic, and not words to draft.
  ['Have you worked on the water before?', 'choice', 'unknown'],
  [DRAWS, 'longText', 'question'],
  ['Anything else we should know?', 'longText', 'question'],
  ['When could you start?', 'choice', 'start-date'],
  ['Which languages do you work in?', 'checkboxes', 'unknown'],
  ['How do you describe your gender?', 'choice', 'gender'],
];

/**
 * The Workday stand-in (`e2e/sites/workday/`, not measured), its steps in order, as the page
 * reader reads it.
 */
const WORKDAY: readonly SetQuestion[] = [
  // A yes or no about the person and this employer: no topic.
  ['Have you previously worked for Practice Studio?', 'choice', 'worked-here'],
  ['Country', 'combobox', 'country'],
  ['First Name', 'text', 'first-name'],
  ['Last Name', 'text', 'last-name'],
  ['Address Line 1', 'text', 'address'],
  ['City', 'text', 'city'],
  ['Postal Code', 'text', 'postal-code'],
  ['Email Address', 'text', 'email'],
  // The kind of phone, not its number.
  ['Phone Device Type', 'combobox', 'unknown'],
  ['Phone Number', 'text', 'phone'],
  ['Phone country code', 'select', 'phone-code'],
  ['Are you legally authorized to work in Norway?', 'combobox', 'work-authorization'],
  [
    'Are you legally authorized to work in Norway or Sweden without requiring sponsorship now or in the future?',
    'choice',
    'work-authorization',
  ],
  ['Can you legally work in Norway without visa sponsorship?', 'choice', 'work-authorization'],
  [
    'Will you now or in the future require sponsorship to work in Norway?',
    'combobox',
    'visa-sponsorship',
  ],
  [DRAWS, 'longText', 'question'],
  ['Gender', 'combobox', 'gender'],
  ['Veteran Status', 'combobox', 'veteran-status'],
  ["I have read and agree to Practice Studio's privacy notice", 'checkbox', 'unknown'],
];

/** Onboarding's practice form (`PracticeForm.tsx`), in the form's order. */
const PRACTICE: readonly SetQuestion[] = [
  ['First name', 'text', 'first-name'],
  ['Last name', 'text', 'last-name'],
  ['Email', 'email', 'email'],
  ['Phone', 'tel', 'phone'],
  ['City', 'text', 'city'],
  ['LinkedIn profile', 'url', 'linkedin'],
  ['Current company', 'text', 'current-company'],
  ['Current title', 'text', 'current-title'],
  [
    'Will you now or in the future need visa sponsorship to work in the UK?',
    'select',
    'visa-sponsorship',
  ],
  ['What are you looking for in your next role?', 'longText', 'question'],
];

const of = (kind: FieldKind, topic: Topic, ...asked: string[]): SetQuestion[] =>
  asked.map((each) => [each, kind, topic]);
const text = (topic: Topic, ...asked: string[]): SetQuestion[] => of('text', topic, ...asked);

/** Each topic, in more of the ways forms word it. */
const WORDINGS: readonly SetQuestion[] = [
  // What the profile answers.
  ...text('first-name', 'Given name', 'Forename'),
  ...text('last-name', 'Surname', 'Family name'),
  ...text('full-name', 'Name', 'Your name', 'Legal name', 'Your full legal name'),
  // Both parts asked for in one box, as Ashby forms often word it: the whole name, not the last.
  ...text(
    'full-name',
    'First and Last Name',
    'First & last name',
    'First name and last name',
    'First/Last Name',
    'Given and family name',
    'Last name, first name',
    'Surname and given name',
    'Name (first and last)',
  ),
  ...text('email', 'E-mail address', 'Email address', 'What is your email address?'),
  ...of('email', 'email', 'Contact'),
  ...text(
    'phone',
    'Phone number',
    'Mobile number',
    'Telephone',
    'Cell phone',
    'Cell',
    'Cell number',
  ),
  ...of('tel', 'phone', 'Number to reach you on'),
  ...text('city', 'Town', 'City of residence'),
  ...text('region', 'State', 'Province', 'County', 'State/Province', 'Region'),
  ...text('country', 'Country', 'Country/Region', 'Country of residence'),
  ...of('select', 'country', 'Country'),
  ...text('postal-code', 'Zip code', 'ZIP Code', 'Postcode', 'Postal code'),
  // Where they are, asked in one line: the city with its region and country.
  ...text('location', 'Location', 'Your location', 'Your current location'),
  ...text('location', 'Where are you based?', 'Where are you currently located?'),
  ...text('location', 'Where do you live?'),
  ...text('location', 'City, State', 'City and country', 'Current city and state of residence'),
  ...of('combobox', 'location', 'Location'),
  // With a postcode in the same line it's more than the place, and is read as the city.
  ...text('city', 'City, State, Zip'),
  ...text('address', 'Address', 'Street address', 'Home address', 'What is your address?'),
  ...text('linkedin', 'LinkedIn'),
  ...text('github', 'GitHub', 'Github profile'),
  ...text('portfolio', 'Portfolio', 'Link to your portfolio'),
  ...text('website', 'Website', 'Personal site', 'Your website URL'),
  ...text('current-company', 'Current employer'),
  ...text('current-title', 'Current job title'),
  // The job they're in or, if none, the one they left last; through an aside too.
  ...text('latest-company', 'Most recent employer', 'Name of your current (or latest) employer'),
  ...text('latest-title', 'Most recent position', 'Current (or most recent) job title'),
  // An aside that sets a condition isn't read past: it isn't the profile's to answer.
  ...of('text', 'unknown', 'Legal name (if different from above)'),
  ...text('school', 'School', 'University', 'College or university'),
  ...text('degree', 'Degree', 'Highest qualification'),
  ...text('field-of-study', 'Field of study', 'Major', 'Area of study'),
  ...text('graduation-date', 'Graduation date', 'Graduation year', 'When did you graduate'),
  ...text('graduation-date', 'Graduated in'),
  ...of('file', 'resume', 'Resume', 'CV', 'Curriculum vitae', 'Upload your résumé'),
  ...of('file', 'cover-letter', 'Cover letter'),
  // A file a site asks for to fill its own form from isn't the resume question, though it
  // names a resume: given there, the site writes over what's been filled.
  ...of(
    'file',
    'unknown',
    'Autofill from resume',
    'Upload your resume to auto-fill the application',
    'Import your CV to prefill this form',
    'Parse my resume',
    'Pre-populate from your résumé',
    // Written apart, or with a hyphen that isn't the keyboard's.
    'Auto fill from resume',
    'Pre populate with your résumé',
    'Auto\u2011fill from your CV',
    'Pre  fill from your resume',
  ),
  // "Important" isn't "import", and a resume asked for plainly is still the resume.
  ...of('file', 'resume', 'Important: attach your resume', 'Resume (PDF preferred)'),
  // A job's own words beside it, near those a site says it reads a file with in other languages.
  ...of(
    'file',
    'resume',
    'Resume/CV for Data Analyst',
    'Resume: Automation Engineer',
    'Resume: Compilation Engineer',
    'Attach your resume. An automatic confirmation follows.',
  ),

  // What's never guessed (SPEC 2.4): a saved answer, or the person.
  ...of(
    'choice',
    'work-authorization',
    'Are you authorized to work in the United States?',
    'Do you have the right to work in the UK?',
    'Are you eligible to work in Canada?',
  ),
  ...text('work-authorization', 'Citizenship', 'Nationality', 'Work permit status'),
  ...of('select', 'work-authorization', 'Work authorization', 'Work authorisation status'),
  ...of(
    'choice',
    'visa-sponsorship',
    'Will you now or in the future require visa sponsorship?',
    'Do you need a visa to work here?',
    // English, though "u" and "sponsoring" are Dutch words too.
    'Do you require visa sponsoring to work in the U.S.?',
    'Sponsoring (U.S. work visa)',
    // "Sponsoring" by itself, with no visa.
    'Will you now or in the future require sponsoring for U.S. employment?',
  ),
  ...text(
    'salary',
    'Salary expectations',
    'Expected compensation',
    'Desired pay',
    'Hourly rate',
    // Pay in an HR term all the same where the question makes it the person's.
    'Current salary and benefits',
    'Desired salary band',
    'Salary scale',
    'What is your current compensation and benefits package?',
    'What salary band are you targeting?',
    'What salary band are you aiming for?',
    'What are your expectations regarding salary and benefits?',
    'What salary and benefits package would you accept?',
    // Pay asked as income or earnings.
    'What is your current income?',
    'What is your annual income?',
    'Current earnings',
    'What are your wage expectations?',
    'Earnings expectations',
    // Pay asked with a verb, and no word for it.
    'How much would you like to be paid?',
    'How much do you currently earn?',
    'How much are you making now?',
    'How much do you make a year?',
    'How much are you paid now?',
    'What would you like to be paid, and why?',
    'What are you looking to earn?',
    'What do you hope to earn from this role?',
    'What do you want to earn from your next role?',
    'How much do you make at your current job?',
  ),
  ...of('choice', 'relocation', 'Are you willing to relocate?', 'Would you be open to move?'),
  // Whether they've worked at a company, as a choice; which one is the plan's to check.
  ...of(
    'select',
    'worked-here',
    'Have you ever worked for Harbour Ferries, as an employee or a contractor?',
    'Are you currently, or have you previously, worked at Harbour Ferries?',
    'Have you been employed by Harbour Ferries or any of its subsidiaries?',
    'Are you a current or former employee of Harbour Ferries?',
  ),
  // "Worked with" is using something; asked in a box, it wants more than a yes.
  ...of('select', 'unknown', 'Have you worked with its route-planning API?'),
  ...text('start-date', 'Earliest start date', 'Notice period', 'When could you start?'),
  ...text('start-date', 'Available from', 'Date available', 'Date available for work'),
  ...of('date', 'start-date', 'Date available to start', 'Available date for this role'),
  ...of('longText', 'question', 'What would you make available from day one?'),
  ...of('date', 'unknown', 'Date available for interview', 'Available date for a call'),
  ...of('date', 'unknown', 'Date available for a trial shift', 'Date available to talk'),
  ...of('date', 'unknown', 'Date available (interview)'),
  ...of('select', 'start-date', 'When can you start?', 'Availability to join'),
  ...of('date', 'start-date', 'Earliest date to start'),
  ...of('combobox', 'gender', 'What is your gender identity?', 'Sex'),
  // Transgender experience is asked on its own, not as their gender.
  ...of('choice', 'transgender', 'Do you identify as transgender?', 'Are you a trans person?'),
  ...of('combobox', 'transgender', 'Do you have transgender experience?'),
  ...of('combobox', 'ethnicity', 'Race/Ethnicity', 'Ethnic origin'),
  // In the plural, as a list that takes several does, and as colour.
  ...of('checkboxes', 'ethnicity', 'Pick the ethnicities that describe you'),
  ...of('choice', 'ethnicity', 'Do you consider yourself a person of colour?', 'Are you BIPOC?'),
  ...of('select', 'sexual-orientation', 'Sexual orientation'),
  ...of(
    'choice',
    'lgbtq',
    'Are you part of the LGBTQIA+ community?',
    'Do you identify as 2SLGBTQ+?',
  ),
  ...of('select', 'religion', 'Religion or belief', 'What is your religion?'),
  ...of('choice', 'religion', 'Are you religious?'),
  ...text('pronouns', 'Pronouns', 'What are your pronouns?'),
  ...of('combobox', 'disability', 'Do you have a disability?'),
  ...of('choice', 'disability', 'Do you consider yourself disabled?'),
  // What they'd need at the interview, for health or a disability.
  ...of(
    'longText',
    'accommodation',
    'Will you need any reasonable adjustments during the interview process?',
    'Please let us know of any accommodations you need for the interview.',
    'Do you require any accommodations?',
    'Do you need an adjustment for the assessment?',
  ),
  ...of('choice', 'accommodation', 'Do you need reasonable accommodation to take part in hiring?'),
  // A disability named with it is the disability's; somewhere to live is relocating, and somewhere
  // to stay for the interview is no one's.
  ...of('choice', 'disability', 'Do you have a disability that needs adjustments at work?'),
  ...of('choice', 'relocation', 'Will you need accommodation if you relocate?'),
  ...of(
    'choice',
    'unknown',
    'Do you need accommodation near the ferry terminal?',
    'Will you need accommodation for the interview?',
  ),
  ...of('combobox', 'veteran-status', 'Have you served in the armed forces?', 'Military service'),
  ...of('date', 'age', 'Date of birth', 'Birthdate'),
  ...of('number', 'age', 'How old are you?'),
  ...of('choice', 'age', 'Are you over 18?', 'Are you at least 18 years of age?'),
  ...of(
    'choice',
    'criminal-record',
    'Have you ever been convicted of a felony?',
    'Do you have a criminal record?',
  ),
  ...of('choice', 'background-check', 'Do you consent to a background check?'),
  ...of('choice', 'drug-test', 'Are you willing to take a drug test?'),
  ...of('choice', 'security-clearance', 'Do you hold a security clearance?'),
  ...of('choice', 'non-compete', 'Are you bound by a non-compete agreement?'),
  ...of('choice', 'non-compete', 'Are you subject to any restrictive covenants?'),
  ...of(
    'choice',
    'ai-use',
    'Did you use AI to write this application?',
    'Were any of your answers AI-generated?',
  ),
  ...of('longText', 'employment-gap', 'Please explain any gaps in your employment'),
  ...of('longText', 'employment-gap', 'Tell us about any employment gaps'),
  ...of(
    'longText',
    'reason-for-leaving',
    'Reason for leaving your last role',
    'Why are you leaving your current job?',
    'Why do you want to leave Northwind?',
    'What made you decide to leave your last position?',
    'What is prompting you to look for a new opportunity?',
    'Why do you want to change jobs?',
    'What is your motivation for the move?',
    'Reason for job change',
    'Why are you open to new opportunities?',
    'Why are you looking for a new role?',
    'Why are you looking to move on from your current company?',
    'Why would you leave a stable job?',
    'Why do you want to change jobs to work closer to home?',
    'Why are you interested in changing jobs?',
    'Reason for switching employers',
    'What motivates you to leave your current job?',
    'What is driving you to leave?',
    'What pushed you to leave your last role?',
    'What drives your decision to leave?',
    'What was behind your decision to quit your last job?',
    'What motivates you to change jobs?',
  ),
  ...of('longText', 'weakness', 'What is your greatest weakness?'),
  ...of(
    'longText',
    'health-caregiving',
    'Do you have any health conditions we should know about?',
    'Do you have caring responsibilities?',
    'Are you caregiving for anyone at home?',
  ),
  // A profile word in a never-guessed question doesn't hide it.
  ...text('background-check', 'Phone number for your background check'),
  ...text('salary', 'Salary in your current role'),

  // Open questions: a draft can answer them, or the person does.
  ...of('longText', 'question', 'Tell us about a time you solved a hard problem'),
  // What's earned or made that isn't money isn't pay.
  ...of(
    'longText',
    'question',
    'How do you hope to earn customers’ trust?',
    'How much did you make use of tests?',
    'How much do you enjoy making decisions?',
    'How much do you like making music?',
    'Which certifications are you hoping to earn?',
    'What do you expect to earn from this course?',
    'What do you hope to earn from this certification?',
    'What do you want to earn from these projects?',
    'What do you want to earn from your studies?',
    'What do you hope to earn from it?',
    'What do you hope to earn through volunteering?',
    'What do you hope to earn by the end of the program?',
    'What do you expect to earn from working here?',
  ),
  // Income, earnings and wages that are finance's or HR's aren't pay.
  ...of(
    'longText',
    'question',
    'Describe your experience trading fixed income products.',
    'Have you prepared earnings releases or led earnings calls?',
    'Describe your experience with wage and hour compliance.',
    'Walk us through your income statement analysis.',
    // A company's income in a period, or its expected earnings, isn't pay.
    'Have you grown annual earnings by 20%?',
    'Have you increased the annual income of a business unit?',
    'Describe your experience with the target earnings model of a sales team.',
    'How would you model expected earnings growth for a retailer?',
    // Pay inside an HR or payroll term isn't pay.
    'Describe your experience with compensation and benefits.',
    'Have you handled workers’ compensation claims?',
    'Have you run salary benchmarking for a team?',
    'What is the expected income from this product launch?',
    'How did you forecast the expected earnings of the new store?',
    'Did the company beat earnings expectations last quarter?',
  ),
  ...text('question', 'Why do you want to work here?'),
  // Why they're applying, not why they'd leave.
  ...of(
    'longText',
    'question',
    'What made you consider Northwind?',
    'Why are you considering a role at Harbour Ferries?',
    'Why are you looking at roles in logistics?',
    // Nor this job, new to them, or a new challenge in it.
    'Why are you considering this new role at Northwind?',
    'Why are you looking at new roles in logistics?',
    'Why are you exploring a new career in logistics?',
    'Why are you looking for a new challenge?',
    'What made you look for a new challenge?',
    'Why are you switching careers to logistics?',
    'What is your motivation for a career change?',
    'What is your motivation for the switch to product management?',
    'What is your reason for the move to London?',
    'Why are you moving on to product design?',
    'What made you move on to product design?',
    'Why do you think customers leave a product?',
    'Why do you think people change jobs so often?',
    'What motivates you to apply?',
    'What motivates you to join Northwind?',
    // Leaving anything but their job isn't why they'd leave.
    'What motivates you to leave your comfort zone?',
    'What was your decision to leave your comfort zone?',
    'Why are you interested in changing roles to engineering?',
    'Why do you want to switch roles within our team?',
  ),

  // Not the person's own current value, and no question to draft: unknown, left to them.
  ...text('unknown', 'Preferred name', 'Middle name', 'Previous employer', 'Address line 2'),
  ...text('unknown', 'Emergency contact phone', 'Reference email', 'Manager name'),
  // The kind of phone, not its number.
  ...of('select', 'unknown', 'Phone type', 'Type of phone', 'Phone number type'),
  // A place the form offers or asks them to choose, not where they are.
  ...text('unknown', 'Preferred location', 'Office location', 'Location preference'),
  ...of('select', 'unknown', 'Which location are you applying to?'),
  ...of('file', 'unknown', 'Portfolio samples', 'Transcript'),
  ...of('checkbox', 'unknown', 'I agree to the privacy policy'),
  // Asks about a profile word, not for it.
  ...of('choice', 'unknown', 'Do you have a degree?', 'Do you have a LinkedIn profile?'),
  // Years with a skill, or of all their work, where a number, a range or a yes answers it.
  ...text(
    'years',
    'How many years of experience do you have with radar?',
    'How many years have you worked with sonar?',
    'Years of professional experience',
  ),
  ...of('select', 'years', 'Years of experience with chart plotting'),
  ...of('choice', 'years', 'Do you have 3+ years of experience in radar navigation?'),
  // In a long answer, it's something to tell.
  ...of('longText', 'question', 'Describe your years of experience with radar.'),
  // Where they found the job: "hear" and "find out about" by themselves, the other verbs only with
  // the job after them.
  ...text(
    'how-heard',
    'How did you hear about us?',
    'Where did you first hear about this role?',
    'How did you find out about this opening?',
    // The employer named, and a word before the job.
    'How did you find out about Northwind?',
    'How did you find out about the open position?',
    'How did you learn about the advertised role?',
    'Where did you see this position advertised?',
    'How did you come across the job?',
    'How did you discover our company?',
    'How did you first learn of this opportunity?',
  ),
  // Asks something else with the same verbs.
  ...of(
    'longText',
    'question',
    'How did you learn TypeScript?',
    'How did you find working remotely?',
    'How did you come across this bug?',
    // Us or the job, but not right after the verb.
    'How did you find the onboarding for the role?',
    'How did you learn the skills this job needs?',
    'How did you come across the idea for this role?',
    // Only a word a posting puts before the job counts.
    'How did you find the first job you had at sea?',
  ),
];

export const QUESTION_SET: readonly SetQuestion[] = [
  ...GREENHOUSE,
  ...LEVER,
  ...ASHBY,
  ...WORKDAY,
  ...PRACTICE,
  ...WORDINGS,
  ...ASKED_IN_OTHER_LANGUAGES,
];
