import { describe, expect, it } from 'vitest';
import { asksWhoTheyAre } from './who-they-are';

describe('a question asking who the person is', () => {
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
    'Geschlecht',
    'Quel est votre genre ?',
  ])('is read by its words: “%s”', (question) => {
    expect(asksWhoTheyAre(question, ['Yes', 'No'])).toBe(true);
  });

  it.each([
    ['Woman', 'Man', 'Non-binary'],
    ['She/her', 'He/him', 'They/them'],
    ['Gay', 'Straight'],
    ['Christian', 'Sikh', 'No religion'],
    ['Hispanic or Latino', 'Not Hispanic or Latino'],
    ['I have a disability', 'I don’t have a disability'],
    ['I am a protected veteran', 'I am not a protected veteran'],
  ])('is read by its choices, whatever its words: %s', (...choices) => {
    expect(asksWhoTheyAre('Which of these applies to you?', choices)).toBe(true);
  });

  it.each([
    ['How many years have you worked on deck?', ['Under 2', '2 to 5', 'Over 5']],
    ['Which office would you work from?', ['Harbourside', 'Old Town']],
    ['Do you hold a valid driving licence?', ['Yes', 'No']],
    ['Which languages do you work in?', ['English', 'Norwegian', 'Danish']],
    ['Which team are you applying to?', ['Manifest', 'Maintenance', 'Romance languages desk']],
  ])('isn’t read from another question: “%s”', (question, choices) => {
    expect(asksWhoTheyAre(question, choices)).toBe(false);
  });
});
