import { describe, expect, it } from 'vitest';
import type { FieldKind } from '../page/snapshot/fields';
import { assessmentIn, assessmentStartedBy } from './assessment';

/* Assessments, found in code (SPEC 2.4), as made-up forms word them. */

/** A field of a made-up form: its kind and words, and the files it takes where it's a file. */
const field = (
  kind: FieldKind,
  label: string,
  { group = '', hint = '', accept }: { group?: string; hint?: string; accept?: string } = {},
) => ({ kind, label, group, hint, limits: accept === undefined ? {} : { accept } });

const answered = (label: string, kind: FieldKind = 'longText') => assessmentIn(field(kind, label));

describe('an assessment in a form’s field (SPEC 2.4)', () => {
  it('finds a test of what they know in the question’s own words', () => {
    for (const question of [
      'How would you design a rate limiter?',
      'How would you debug a memory leak in a long-running service?',
      'How would you estimate the number of ferries crossing the fjord each day?',
      'What is the difference between a process and a thread?',
      "What's the difference between TCP and UDP?",
      'Write a function that returns the second largest number in a list.',
      'Can you write a function that reverses a list?',
      'Write a SQL query that lists every crossing delayed by more than an hour.',
      'What is the output of the following code?',
      'What is the time complexity of binary search?',
      'Solve the following: a ferry leaves at 09:10 and arrives at 10:25. How long is the crossing?',
      'What does this function return for an empty list?',
      'Technical question 1: explain how a hash map handles collisions.',
      'Aptitude test',
      'Personality questionnaire: personality assessment part 2',
      'How would you build a key-value store that survives a restart?',
      'How would you scale the booking database to ten times the crossings?',
      'Explain the difference between a mutex and a semaphore.',
      'What will be the output of the snippet below?',
      'Question 4: calculate the total fuel for three crossings.',
      'Technical question: what happens when a TCP connection is closed?',
      'Solve for x: 3x + 4 = 19.',
    ]) {
      expect(answered(question), question).toBe('test');
    }
  });

  it('finds no test in a question about them, their view, or the employer', () => {
    for (const question of [
      'How would you design our onboarding for new deckhands?',
      'How would you describe your management style?',
      'Explain what draws you to this role.',
      'Tell us about a technical challenge you faced and how you solved it.',
      'What was your hardest technical challenge?',
      'Describe a design task you’re proud of.',
      'What difference do you want to make here?',
      'Why do you want to work at Harbour Ferries?',
      'What is your notice period?',
      'Write a short cover letter.',
      // In a test's shape, but about them or the employer, and more of the kind.
      'How would you solve a conflict between two colleagues?',
      'How would you design a better experience for our passengers?',
      'How would you test a hypothesis about our customers?',
      'What is the result you are proudest of?',
      'How did you solve this problem in your last role?',
      'What attracts you to this function?',
      'What is the difference between a manager and a leader?',
      'How would you design a hiring process for deckhands?',
      'How would you build a finance function from scratch?',
      'How would you design a class for new starters?',
      'How would you estimate the time a refit needs?',
      'Do you have any technical questions for us?',
      'How would you answer this query from a passenger?',
      // Nearer still, each a rule's own words with nothing of a test.
      'What is the output you are proudest of?',
      'What is the time complexity of your typical week?',
      'Calculate your expected start date',
      'Solve for success: what drives you?',
      'Have you read the following code of conduct?',
      'Please confirm you agree to this code of conduct.',
      'Have you ever had to write a script for a client?',
      'Do you have any coding questions for us?',
      'Please share your aptitude test results',
      'What did you think of our technical assessment process?',
      'How would you build the API team at a startup?',
      'What is the biggest difference between your last two jobs?',
      'How would you test our new onboarding flow?',
    ]) {
      expect(answered(question), question).toBeUndefined();
    }
  });

  it('finds a take-home task, in its field or the section that holds it', () => {
    expect(answered('Please upload your take-home task.', 'file')).toBe('take-home');
    expect(answered('Your take-home task', 'file')).toBe('take-home');
    expect(answered('Take home assignment', 'url')).toBe('take-home');
    expect(answered('Link to your coding exercise on GitHub', 'url')).toBe('take-home');
    expect(answered('Please complete the attached case study and upload it here.', 'file')).toBe(
      'take-home',
    );
    expect(answered('Upload your completed assignment', 'file')).toBe('take-home');
    expect(answered('Your solution to the brief', 'longText')).toBe('take-home');
    expect(answered('Assignment:', 'file')).toBe('take-home');
    expect(answered('Solution', 'url')).toBe('take-home');
    expect(assessmentIn(field('url', 'Link to your repository', { group: 'Take-home task' }))).toBe(
      'take-home',
    );
    expect(
      assessmentIn(
        field('file', 'Attach', { hint: 'Download the design exercise, then upload it here.' }),
      ),
    ).toBe('take-home');
  });

  it('finds no take-home in pay, in their own work, or in a file named for something else', () => {
    expect(answered('What is your expected take-home pay?', 'text')).toBeUndefined();
    expect(answered('Take home salary (monthly)', 'text')).toBeUndefined();
    expect(answered('Link to a case study you’re proud of', 'url')).toBeUndefined();
    expect(answered('Writing sample', 'file')).toBeUndefined();
    expect(answered('Portfolio', 'url')).toBeUndefined();
    expect(answered('Describe a coding challenge you solved at work.')).toBeUndefined();
    expect(answered('Resume/CV', 'file')).toBeUndefined();
    // Only a file or a link is asked for by the task's name alone.
    expect(answered('Solution', 'text')).toBeUndefined();
    // Its results, a challenge of theirs, their last one, and take-home tasks in general, or a
    // question to them about it.
    expect(answered('Please attach your test certificate', 'file')).toBeUndefined();
    expect(answered('Upload your test results', 'file')).toBeUndefined();
    expect(answered('What was your solution to the challenge?')).toBeUndefined();
    expect(answered('What was the technical challenge?')).toBeUndefined();
    expect(answered('Describe your favourite coding challenge platform.')).toBeUndefined();
    expect(answered('What did you learn from your last take-home project?')).toBeUndefined();
    expect(answered('How do you feel about take-home tasks?')).toBeUndefined();
    expect(answered('Your thoughts on take-home assessments in hiring?')).toBeUndefined();
    expect(answered('Would you be able to complete a take-home task this week?')).toBeUndefined();
  });

  it('finds a timed test, in its field or the words around it', () => {
    expect(answered('Timed test: answer within the time shown.')).toBe('timed');
    expect(answered('30-minute assessment')).toBe('timed');
    expect(
      assessmentIn(
        field('longText', 'Your answer', {
          hint: 'You will have 45 minutes to complete this section once you start.',
        }),
      ),
    ).toBe('timed');
    expect(
      assessmentIn(field('longText', 'Answer', { group: 'Section 2: the timer starts now' })),
    ).toBe('timed');
    expect(assessmentIn(field('longText', 'Answer', { hint: 'This test has a time limit.' }))).toBe(
      'timed',
    );
    // A test's own words that say "may" are still the test.
    expect(
      assessmentIn(
        field('longText', 'Your answer', {
          hint: 'This timed test lasts 30 minutes and you may use a calculator.',
        }),
      ),
    ).toBe('timed');
    // Nor are its words that name a later stage beside it, or say what it asks with "will".
    for (const hint of [
      'You will be asked to complete this timed test in 30 minutes.',
      'You will be required to finish this timed test in one sitting.',
      'This timed test will be discussed at interview.',
      'Your score on this timed test decides if you are invited to interview.',
      'We will require you to complete the timed test in one sitting.',
    ]) {
      expect(assessmentIn(field('longText', 'Answer', { hint }))).toBe('timed');
    }
    expect(
      assessmentIn(
        field('file', 'Upload', { hint: 'You will be asked to record a short video answer.' }),
      ),
    ).toBe('recorded');
    expect(
      assessmentIn(
        field('longText', 'Answer', { hint: 'This coding test is the next step after your CV.' }),
      ),
    ).toBe('test');
  });

  it('finds no timed test in a time of theirs, a form’s closing time, or a later stage', () => {
    expect(answered('Tell us about a time you worked to a tight time limit.')).toBeUndefined();
    expect(answered('Describe a 2-hour task you completed under pressure.')).toBeUndefined();
    expect(answered('Tell us about a timed test you have taken.')).toBeUndefined();
    expect(
      assessmentIn(
        field('text', 'Notice period', {
          hint: 'Applications close at midnight; there is a time limit.',
        }),
      ),
    ).toBeUndefined();
    expect(
      assessmentIn(
        field('longText', 'Anything else?', {
          hint: 'You will have 10 minutes to present at interview.',
        }),
      ),
    ).toBeUndefined();
    expect(
      assessmentIn(
        field('text', 'Preferred interview time', { hint: 'Interviews last 30 minutes.' }),
      ),
    ).toBeUndefined();
    expect(
      assessmentIn(
        field('longText', 'Why Harbour Ferries?', { hint: 'There is no time limit on this form.' }),
      ),
    ).toBeUndefined();
    expect(
      assessmentIn(field('longText', 'Anything else?', { hint: 'Take as long as you need.' })),
    ).toBeUndefined();
  });

  it('finds an answer to record on video or audio, by its words or the files it takes', () => {
    expect(answered('Record a short video introducing yourself.', 'file')).toBe('recorded');
    expect(answered('Please record a 60-second video answer', 'file')).toBe('recorded');
    expect(answered('Video introduction', 'url')).toBe('recorded');
    expect(answered('Audio response to question 3', 'file')).toBe('recorded');
    expect(answered('Voice note', 'file')).toBe('recorded');
    expect(answered('Link to a two-minute video introducing yourself', 'url')).toBe('recorded');
    // Asked politely, it's still asked.
    expect(answered('Can you record a 1-minute video introducing yourself?', 'file')).toBe(
      'recorded',
    );
    expect(answered('Could you record yourself answering the question below?', 'file')).toBe(
      'recorded',
    );
    expect(
      assessmentIn(
        field('file', 'Upload', { hint: 'Record a short video answer to the question above.' }),
      ),
    ).toBe('recorded');
    expect(assessmentIn(field('file', 'Attach', { accept: 'video/*' }))).toBe('recorded');
    expect(assessmentIn(field('file', 'Upload', { accept: '.mp4, .mov,.webm' }))).toBe('recorded');
    expect(assessmentIn(field('file', 'Upload', { accept: 'audio/mpeg,audio/wav' }))).toBe(
      'recorded',
    );
  });

  it('finds nothing to record in their own recordings, a later stage, or a file that takes documents too', () => {
    // Their own recordings, a question to them about recording, and a step that may come later.
    expect(answered('Do you have a video recording of your talk?', 'text')).toBeUndefined();
    expect(answered('Link to a video of yourself speaking at a conference', 'url')).toBeUndefined();
    expect(answered('Share a video answer you recorded for another role.')).toBeUndefined();
    expect(answered('Do you have experience recording video content?')).toBeUndefined();
    expect(answered('Tell us how you would record a video for our passengers.')).toBeUndefined();
    expect(answered('How would you record a video for our passengers?')).toBeUndefined();
    expect(answered('Are you comfortable recording a video answer?')).toBeUndefined();
    expect(answered('Have you ever recorded a video answer for an application?')).toBeUndefined();
    expect(
      assessmentIn(
        field('text', 'Phone', { hint: 'We may ask you to record a video answer later.' }),
      ),
    ).toBeUndefined();
    expect(answered('Link to your showreel', 'url')).toBeUndefined();
    expect(answered('Which video editing tools do you use?', 'text')).toBeUndefined();
    expect(assessmentIn(field('file', 'Portfolio', { accept: '.pdf,.mp4' }))).toBeUndefined();
    expect(assessmentIn(field('file', 'Resume', { accept: '.pdf,.docx' }))).toBeUndefined();
    expect(assessmentIn(field('file', 'Attach', { accept: '' }))).toBeUndefined();
  });

  it('reads a test from the question alone, and a section’s name only for its written answers', () => {
    // A section of technical questions can hold a link to their profile, which is theirs to give.
    expect(
      assessmentIn(field('url', 'GitHub profile', { group: 'Technical questions' })),
    ).toBeUndefined();
    expect(
      assessmentIn(field('url', 'GitHub profile', { group: 'Technical assessment' })),
    ).toBeUndefined();
    expect(assessmentIn(field('longText', 'Question 1', { group: 'Technical assessment' }))).toBe(
      'test',
    );
    expect(
      assessmentIn(
        field('longText', 'Question 1', {
          group: 'Technical assessment (you may use any language)',
        }),
      ),
    ).toBe('test');
    expect(
      assessmentIn(field('longText', 'Your answer', { group: 'Technical questions' })),
    ).toBeUndefined();
  });

  it('finds none in a field the person only chooses in, though it’s about a test', () => {
    for (const kind of ['choice', 'select', 'checkbox', 'combobox'] as const) {
      expect(answered('Are you happy to complete a take-home task?', kind)).toBeUndefined();
      expect(answered('Can you do a 30-minute timed test this week?', kind)).toBeUndefined();
      expect(answered('Are you comfortable recording a video answer?', kind)).toBeUndefined();
      // Not a question to them, so only the kind of field it is stops these.
      expect(
        answered('I agree to complete the take-home task within a week', kind),
      ).toBeUndefined();
      expect(answered('Preferred format: video answer or written answer', kind)).toBeUndefined();
      expect(answered('Coding test language', kind)).toBeUndefined();
    }
  });
});

describe('an action on the page that starts an assessment (SPEC 2.4)', () => {
  it('finds one that starts a test, a timed test, a take-home or a recording', () => {
    expect(assessmentStartedBy('Start the test')).toBe('test');
    expect(assessmentStartedBy('Begin assessment')).toBe('test');
    expect(assessmentStartedBy('Take the aptitude test')).toBe('test');
    expect(assessmentStartedBy('Continue to assessment')).toBe('test');
    expect(assessmentStartedBy('Start the 30-minute test')).toBe('timed');
    expect(assessmentStartedBy('Start timer')).toBe('timed');
    expect(assessmentStartedBy('Open the take-home assignment')).toBe('take-home');
    expect(assessmentStartedBy('Record')).toBe('recorded');
    expect(assessmentStartedBy('Start recording')).toBe('recorded');
    expect(assessmentStartedBy('Record your answer')).toBe('recorded');
    expect(assessmentStartedBy('Record video answer')).toBe('recorded');
  });

  it('finds none in the form’s own steps', () => {
    for (const label of [
      'Submit application',
      'Start your application',
      'Begin application',
      'Next',
      'Continue',
      'Take me to the job',
      'Records',
      'Recording tips',
      'Open test results',
      'Go to assessment results',
      'Take the assessment later',
      'Upload resume',
      'Attach',
    ]) {
      expect(assessmentStartedBy(label), label).toBeUndefined();
    }
  });
});
