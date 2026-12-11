import { describe, expect, it } from 'vitest';
import { agrees, isAgreement } from './agreement';

const box = (label: string, hint = '') => ({ kind: 'checkbox' as const, label, hint });

describe('a box agreeing to an employer’s terms', () => {
  it.each([
    'I agree to Practice Studio’s privacy policy',
    'I have read and acknowledge the applicant privacy notice.',
    'I certify that the information I have given is true and complete.',
    'By ticking this box I consent to Northwind Freight keeping my details for a year.',
    'I understand my answers will be kept for twelve months.',
    'Ich habe die Datenschutzerklärung gelesen und bin einverstanden.',
    'Ich stimme der Datenschutzerklärung zu.',
    'J’accepte la politique de confidentialité.',
    'He leído y acepto la política de privacidad.',
    'Ik ga akkoord met de privacyverklaring.',
    'Li e concordo com a política de privacidade.',
    'Ho letto l’informativa sulla privacy e acconsento.',
    'Jag godkänner integritetspolicyn.',
    'Jeg godtar personvernerklæringen.',
    'Jeg har læst og accepterer privatlivspolitikken.',
  ])('reads “%s” as one', (words) => {
    expect(isAgreement(box(words))).toBe(true);
  });

  it('reads a radio of one by its question and its own words, as the page reader gives them', () => {
    expect(
      isAgreement(
        box(
          'Your details will be used to consider you for this role.',
          'I have read and acknowledge Practice Studio’s applicant privacy notice.',
        ),
      ),
    ).toBe(true);
  });

  it('reads a box whose label says something of theirs by its label alone, whatever its hint says', () => {
    expect(
      isAgreement(
        box(
          'I confirm I hold a valid driving licence',
          'See our privacy notice for how we use this.',
        ),
      ),
    ).toBe(false);
  });

  it.each([
    'I’m willing to work from the Harbourside office',
    // Agreeing to something of the person's own, not the employer's terms.
    'I confirm I hold a valid driving licence',
    'I understand Norwegian well enough to work in it',
    'Ich bestätige, dass ich einen Führerschein habe.',
    // Words a real answer uses too, that aren't the employer's terms.
    'I confirm I can start within my notice period',
    'I accept the working conditions of this role, night shifts included',
    'I confirm my application is for the Harbourside office',
    'Subscribe me to job alerts from Coastal Crossings',
    'Send me a copy of my application',
    // Words that hold an agreeing word but not as a word of their own.
    'Disagreeable weather doesn’t stop me',
  ])('doesn’t read “%s” as one', (words) => {
    expect(isAgreement(box(words))).toBe(false);
  });

  it('reads only a lone box: a list or a yes or no asking whether they agree is a question', () => {
    for (const kind of ['select', 'choice', 'checkboxes', 'switch', 'text'] as const) {
      expect(isAgreement({ kind, label: 'Do you agree to work weekends?', hint: '' })).toBe(false);
    }
  });
});

describe('words that agree to something', () => {
  it('reads a box or a question that agrees to anything, the employer’s terms or not', () => {
    for (const label of [
      'I agree to Practice Studio’s privacy policy',
      'I confirm I hold a valid boatmaster’s licence',
      'Do you consent to a check of your references?',
    ]) {
      for (const kind of ['checkbox', 'select', 'choice'] as const) {
        expect(agrees({ kind, label, group: '', hint: '' })).toBe(true);
      }
    }
  });

  it('reads a group’s question where a field has no words of its own, and a lone box’s hint', () => {
    expect(agrees({ kind: 'choice', label: '', group: 'I accept the rota', hint: '' })).toBe(true);
    expect(agrees({ kind: 'checkbox', label: 'Yes', group: '', hint: 'I certify it' })).toBe(true);
    expect(
      agrees({ kind: 'select', label: 'Office', group: '', hint: 'We confirm by email' }),
    ).toBe(false);
  });

  it('reads a question that asks for no agreement as none', () => {
    for (const label of [
      'Which office would you work from?',
      'Do you hold a boatmaster’s licence?',
    ]) {
      expect(agrees({ kind: 'select', label, group: '', hint: '' })).toBe(false);
    }
  });
});
