import { describe, expect, it } from 'vitest';
import { fromTitle } from './from-title';

/* What an interview's title says of its application, over made-up titles. */

describe('the application an interview’s title names', () => {
  it('is its company, where a word for an interview is all the rest of it', () => {
    for (const title of [
      'Interview, Brightwater Ports',
      'Interview with Brightwater Ports',
      'Brightwater Ports interview',
      'Brightwater Ports - Phone screen',
      'Phone screen: Brightwater Ports',
      'Second interview at Brightwater Ports',
      '[Brightwater Ports] Technical interview',
      'Final interview | Brightwater Ports',
    ])
      expect(fromTitle(title), title).toEqual({ company: 'Brightwater Ports' });
  });

  it('is its job too, where it names both', () => {
    for (const title of [
      'Deck Officer interview, Brightwater Ports',
      'Brightwater Ports: Deck Officer interview',
      'Interview for Deck Officer at Brightwater Ports',
      'Interview for the Deck Officer role with Brightwater Ports',
      'Brightwater Ports interview for Deck Officer',
      'Deck Officer interview, with Brightwater Ports',
      // What it's for, over a name beside "interview".
      'Brightwater Ports: Ama Mensah interview for Deck Officer',
      'Deck Officer, Brightwater Ports: interview',
      'Deck Officer @ Brightwater Ports (video interview)',
    ])
      expect(fromTitle(title), title).toEqual({
        title: 'Deck Officer',
        company: 'Brightwater Ports',
      });
    expect(fromTitle('Interview for Deck Officer')).toEqual({ title: 'Deck Officer' });
  });

  it('is the company’s own part over who it’s with, and nothing where it names neither', () => {
    expect(fromTitle('Interview with Ama Mensah, Brightwater Ports')).toEqual({
      company: 'Brightwater Ports',
    });
    for (const title of ['Phone screen', 'Panel interview', 'Interview', 'ONSITE', '', ' - '])
      expect(fromTitle(title), title).toEqual({});
  });

  it('keeps a name’s own marks and words, whole', () => {
    expect(fromTitle('Interview with Harbour-Line')).toEqual({ company: 'Harbour-Line' });
    expect(fromTitle('Interview: Screenwright')).toEqual({ company: 'Screenwright' });
    expect(fromTitle('Interview: Seacall Marine')).toEqual({ company: 'Seacall Marine' });
    expect(fromTitle('Interview, Forth & Atlow')).toEqual({ company: 'Forth & Atlow' });
    expect(fromTitle('Interview, Ytre Havn Rederi AS')).toEqual({ company: 'Ytre Havn Rederi AS' });
  });

  it('is never longer than an application keeps', () => {
    expect(fromTitle(`Interview, ${'a'.repeat(400)}`).company).toHaveLength(300);
    expect(fromTitle(`Interview for ${'a'.repeat(400)}`).title).toHaveLength(300);
  });
});
