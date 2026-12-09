import { describe, expect, it } from 'vitest';
import { HEARD_ASKED } from '../engine/question-set-languages';
import { kindFromWording, KINDS_ASKED, type QuestionKind } from './kinds';

/**
 * Open questions as application forms word them, each with the kind it's sorted as, or nothing
 * where the wording doesn't say and the model is asked. All of it is in my own words.
 */
const SET: readonly (readonly [question: string, kind: QuestionKind | undefined])[] = [
  // A time when: a story.
  ['Tell us about a time you disagreed with a teammate. How did you resolve it?', 'a-time-when'],
  ['Tell me about a project you led from start to finish.', 'a-time-when'],
  ['Walk us through a situation where a launch went wrong.', 'a-time-when'],
  ['Describe a time when you had to learn something quickly.', 'a-time-when'],
  ['Share an occasion when you changed your mind because of data.', 'a-time-when'],
  ['Think of one time you missed a deadline. What happened?', 'a-time-when'],
  ['Give us an example of feedback that changed how you work.', 'a-time-when'],
  ['Have you ever had to deliver bad news to a client?', 'a-time-when'],
  ['What accomplishment are you most proud of?', 'a-time-when'],
  ['What is the hardest problem you have solved at work?', 'a-time-when'],
  ['Describe a migration you led from start to finish.', 'a-time-when'],
  ['Please describe an outage that you handled, and what changed after it.', 'a-time-when'],
  // A story or a skill check that mentions a word of the never-guessed table is still one.
  ['Tell us about a time you used AI to improve this process.', 'a-time-when'],
  ['Describe a project where you used generative AI in a production application.', 'a-time-when'],
  // A skill check.
  ['How would you design a rate limiter for a public API?', 'skill-check'],
  ['Explain how a browser renders a page, in your own words.', 'skill-check'],
  ['What is the difference between a process and a thread?', 'skill-check'],
  ['Write a function that reverses a linked list, in any language.', 'skill-check'],
  ['Please complete the take-home exercise linked below.', 'skill-check'],
  ['How would you design a compensation planning tool for HR teams?', 'skill-check'],
  // Their level with a skill.
  ['What is your level of experience with radar?', 'skill-check'],
  ['How proficient are you in Norwegian?', 'skill-check'],
  ['How well do you know SeaChart?', 'skill-check'],
  // Why.
  ['Why do you want to work at Northwind?', 'why'],
  ['Why are you interested in this position?', 'why'],
  ['Why this company, and why now?', 'why'],
  ['What excites you about working on logistics software?', 'why'],
  ['What makes you want to join a team of our size?', 'why'],
  ['What are you looking for in your next role?', 'why'],
  ['Briefly, what is your interest in the role?', 'why'],
  ['Why Northwind?', 'why'],
  ['What draws you to working on the water?', 'why'],
  // How they work.
  ['How do you prioritise when everything is urgent?', 'how-you-work'],
  ['How has remote work changed the way you approach your job?', 'how-you-work'],
  ['Describe the way you organise your day.', 'how-you-work'],
  ['How do you give feedback to someone more senior than you?', 'how-you-work'],
  ['How would you approach your first week on the team?', 'how-you-work'],
  ['What is your approach to code review?', 'how-you-work'],
  ['How would you describe your working style?', 'how-you-work'],
  ['What does your ideal team look like?', 'how-you-work'],
  ['What would you focus on in your first 90 days?', 'how-you-work'],
  // An opinion.
  ['What do you think is the biggest risk for remote-first companies?', 'opinion'],
  ['What is your take on pair programming?', 'opinion'],
  ['If you could change one thing about our app, what would it be?', 'opinion'],
  ['What would you improve about our onboarding flow?', 'opinion'],
  ['Do you agree that every team needs a designer?', 'opinion'],
  ['Do you think estimates are worth the time they take?', 'opinion'],
  ['What is your favourite product, and what makes it good?', 'opinion'],
  // About them.
  ['Tell us a little about yourself.', 'about-you'],
  ['Please describe your thesis in a few sentences.', 'about-you'],
  ['Briefly describe your degree programme.', 'about-you'],
  ['Introduce yourself in a few sentences.', 'about-you'],
  ['How would your colleagues describe you?', 'about-you'],
  ['What are your greatest strengths?', 'about-you'],
  ['Is there anything else you would like us to know?', 'about-you'],
  ['What makes you a strong fit for this team?', 'about-you'],
  ['Additional information', 'about-you'],
  ['What should we know about you that is not on your resume?', 'about-you'],
  // Sensitive: never guessed (SPEC 2.4), from the classifier's own table.
  ['Will you now or in the future require visa sponsorship?', 'sensitive'],
  ['Are you legally authorised to work in Norway without sponsorship?', 'sensitive'],
  ['What are your salary expectations?', 'sensitive'],
  ['What is your notice period?', 'sensitive'],
  ['What is your greatest weakness?', 'sensitive'],
  ['Why are you leaving your current job?', 'sensitive'],
  // Why they'd leave, put as why they want something: never drafted from why they're applying.
  ['Why do you want to leave Northwind?', 'sensitive'],
  ['Why do you want to change jobs?', 'sensitive'],
  ['Why are you looking for a new role?', 'sensitive'],
  ['What motivates you to leave your current job?', 'sensitive'],
  ['Have you ever been convicted of a criminal offence?', 'sensitive'],
  // An opinion can ask a sensitive fact, so the table comes before it: one that only mentions a
  // word of the table reads as sensitive, the safe side.
  ['What do you think is a fair salary for this role?', 'sensitive'],
  ['What do you think about the age of AI agents?', 'sensitive'],
  // A yes or no, or an account, that asks a sensitive fact in a story's or a skill's words.
  ['Have you ever failed a drug test?', 'sensitive'],
  ['Have you ever been in the armed forces?', 'sensitive'],
  ['Please explain the gap in your employment history.', 'sensitive'],
  ['How familiar are you with security clearance procedures?', 'sensitive'],
  ['Describe a criminal conviction you received.', 'sensitive'],
  ['Describe a criminal charge you faced.', 'sensitive'],
  // Factual.
  ['How did you hear about this job?', 'factual'],
  ['Where did you see this role advertised?', 'factual'],
  ['How many years of experience do you have with TypeScript?', 'factual'],
  ['Years of professional experience in design', 'factual'],
  ['Do you have experience running user interviews?', 'factual'],
  ['Have you ever used Figma?', 'factual'],
  ['Are you comfortable working from the office three days a week?', 'factual'],
  ['Which languages do you speak fluently?', 'factual'],
  ['Which of the following tools have you used?', 'factual'],
  ['Where are you based?', 'factual'],
  ['What city do you live in?', 'factual'],
  ['Where do you plan to work from?', 'factual'],
  ['Current employer', 'factual'],
  ['What was your GPA?', 'factual'],
  ['Expected graduation date', 'factual'],
  // The wording doesn't say: the model sorts these, with their tap options.
  ['Mentoring', undefined],
  // Something they'd describe, but not something they did.
  ['Describe a product you admire.', undefined],
  ['Describe a tool you use every day.', undefined],
  ['Describe a work environment where you succeed.', undefined],
  ['Describe a role you need to grow into.', undefined],
  // Something they needed or took may be theirs alone (SPEC 2.4): the model sorts it.
  ['Describe an accommodation you needed during the interview process.', undefined],
  ['Describe a gap you took between jobs.', undefined],
  ['Your thoughts on the posting, in a sentence or two', undefined],
  ['In 50 words, what would you bring?', undefined],
  ['Please explain why you are applying.', undefined],
];

describe('sorting a question from its wording', () => {
  it('gives each question in the set its kind, or nothing where the wording doesn’t say', () => {
    const sorted = SET.map(([question]) => [question, kindFromWording(question)] as const);
    expect(sorted).toEqual(SET);
  });

  it('sorts where they found the job as a fact, with no request, in every language', () => {
    const asked = Object.values(HEARD_ASKED).flat();
    expect(asked.filter((question) => kindFromWording(question) !== 'factual')).toEqual([]);
  });

  it('has a question in the set for every wording, so none is there unchecked', () => {
    const unmatched = KINDS_ASKED.flatMap(([kind, wordings]) =>
      wordings
        .filter(
          (wording) =>
            !SET.some(
              ([question, expected]) =>
                expected === kind && wording.test(question.toLowerCase().replace(/[‘’]/g, "'")),
            ),
        )
        .map((wording) => `${kind}: ${String(wording)}`),
    );
    expect(unmatched).toEqual([]);
  });

  it('reads past a required field’s mark, curly quotes and spacing', () => {
    expect(kindFromWording('  Why  do you want to join us? *')).toBe('why');
    expect(kindFromWording('What’s your take on design systems?')).toBe('opinion');
  });
});
