import { describe, expect, it } from 'vitest';
import { isTheirsToTell } from './theirs-to-tell';

describe('a question only the person tells', () => {
  it.each([
    'How do you describe your gender?',
    'Are you a person of transgender experience?',
    'Which race or ethnicity best describes you?',
    'Are you Hispanic or Latino?',
    'What is your sexual orientation?',
    'Do you identify as a member of the LGBTQ+ community?',
    'What is your religion or belief?',
    'What are your pronouns?',
    'Do you have a disability?',
    'Are you a protected veteran?',
    'Are you over 18?',
    'Do you have any unspent criminal convictions?',
    'Will you need any reasonable adjustments for the interview?',
    'Do you have caring responsibilities?',
    'Are you legally authorised to work in Norway?',
    'Will you need visa sponsorship?',
    'Geschlecht',
    'Quel est votre genre ?',
  ])('is read by its words: “%s”', (question) => {
    expect(isTheirsToTell(question, ['Yes', 'No'])).toBe(true);
  });

  it.each([
    ['Woman', 'Man', 'Non-binary'],
    ['She/her', 'He/him', 'They/them'],
    ['Gay', 'Straight'],
    ['Christian', 'Sikh', 'No religion'],
    ['White', 'Asian', 'Black or African American'],
    ['Hispanic or Latino', 'Not Hispanic or Latino'],
    ['I have a disability', 'I don’t have a disability'],
    ['I am a protected veteran', 'I am not a protected veteran'],
  ])('is read by its choices, whatever its words: %s', (...choices) => {
    expect(isTheirsToTell('Which of these applies to you?', choices)).toBe(true);
  });

  it.each([
    ['How many years have you worked on deck?', ['Under 2', '2 to 5', 'Over 5']],
    ['Which office would you work from?', ['Harbourside', 'Old Town']],
    ['Do you hold a valid driving licence?', ['Yes', 'No']],
    ['Which languages do you work in?', ['English', 'Norwegian', 'Danish']],
    ['Which team are you applying to?', ['Manifest', 'Maintenance', 'Romance languages desk']],
  ])('isn’t read from another question: “%s”', (question, choices) => {
    expect(isTheirsToTell(question, choices)).toBe(false);
  });
});
