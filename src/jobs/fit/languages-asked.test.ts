import { describe, expect, it } from 'vitest';
import { languagesSaid } from './languages-asked';

const asked = (line: string) => languagesSaid(line).map(({ says }) => says);
const askedIn = (lines: readonly string[]) => lines.map((line) => [line, ...asked(line)]);

describe('the languages a line of a posting needs', () => {
  it('are those it says someone speaks, but English', () => {
    expect(
      askedIn(['Fluent Norwegian and English', 'You speak Dutch, written and spoken']),
    ).toEqual([
      ['Fluent Norwegian and English', 'Norwegian'],
      ['You speak Dutch, written and spoken', 'Dutch'],
    ]);
    expect(asked('Fluent in both French and Dutch')).toEqual(['French', 'Dutch']);
    expect(asked('Bilingual (English/Spanish)')).toEqual(['Spanish']);
    expect(asked('Languages (all fluent): Danish, Swedish and Finnish')).toEqual([
      'Danish',
      'Swedish',
      'Finnish',
    ]);
    expect(asked('Experience with German ports')).toEqual([]);
  });

  it('are said where the line names them', () => {
    const line = 'Native or near-native Mandarin';
    expect(languagesSaid(line)).toEqual([{ says: 'Chinese', from: 22, to: 30 }]);
    const inside = 'Good languages (fluent Greek)';
    expect(languagesSaid(inside)).toEqual([{ says: 'Greek', from: 23, to: 28 }]);
  });

  it('are none it would only like, whatever it says of others beside them', () => {
    const lines = [
      'Fluent English; German is a strong plus',
      'Fluent English. German is an advantage',
      'Fluency in English, German would be an asset',
      'Fluent English (German is a bonus)',
      'Fluent English - German is welcome',
      'Fluent English, but German isn’t required',
      'Fluent English. German is not a must',
      'Fluent English. German is not strictly necessary',
      'Fluent English. German would be great',
      'Fluent English. German is nice to have',
      'Fluent English. German is good to have',
      'Fluent English and preferably German',
      'Fluent English. German is of benefit',
      'Fluent English. German is beneficial',
      'Fluent English. German is advantageous',
      'Fluent English. German is useful',
      'Fluent English. German is helpful',
      'Fluent English. German is valued',
      'Fluent English. German is highly appreciated',
      'Fluent English. German is meritorious',
      'Fluent English. German is a merit',
      'Fluent English. German is optional',
      'Fluent English. Ideally German too',
      'Fluency in German is desired',
      'Fluency in German is desirable',
      'Fluent German preferred',
      'Ideally, you speak German',
      'Ideally, you are fluent in German',
      'Preferably, you speak German',
      'Bonus: fluent in German and English',
      'A plus: fluent German',
      'Fluent English (bonus points for some German at sea)',
      'Desirable: experience in sales, fluent German',
      'English is a must. Nice to have: experience at sea, fluent German',
      'Fluent German is very useful to us',
      'Fluent German is also welcome in the yard',
      'Fluent German would be of great benefit to the crew',
      'Fluent German welcome',
      'Fluent English. German and French is a plus',
      'Fluent English. German and other languages will be beneficial',
      // Where speaking them is itself what's liked.
      'Fluency in German and English is a plus',
      'Fluency in German and French is preferred',
      'Ability to speak German and French is a plus',
      'Being able to speak German and French is a plus',
      'Speaking German and French is a plus',
      'Being fluent in German and English is preferred',
      'Fluent German, preferred but not required',
      'Fluent German (preferred but not required)',
      'Fluent German (highly desirable)',
      'Fluent English. If you speak German, that’s a plus',
      'Fluent English. German is a nice-to-have',
      'Fluent English. German: nice-to-have',
      'Fluent English; knowledge of German, French, Danish is a plus',
      // A list a sentence starts with, with commas alone.
      'Fluent in English. German, French, Danish a plus',
      'Fluent in English; German, French preferred',
      'Fluent in English; German, French are a plus',
      'Fluent English, with a preference for German',
      'Fluent German (nice to have)',
      'Bilingual English/French — an asset at sea',
      'Fluent German, a strong plus',
      'Fluent English. German a very-big plus',
      'Fluent English. German is plus for the night watch',
      'Fluent English. German and Danish are plus for the night watch',
      'Fluent English. German would be plus',
      'Fluent English, German: strong plus',
      'Fluent English (German: plus)',
      'Fluent German (plus)',
      'Fluent German, strong plus',
      'Fluent English; Danish, Swedish and Finnish (a plus)',
      'Fluent English; German and Danish are pluses',
      'Fluent German, not required',
      'Fluent German, a bonus',
      'Fluent German, an advantage',
      'Fluent German, nice to have',
      'Fluent German, optional',
      'Fluent English. Danish, Swedish and Finnish are a plus',
      'Fluent English. Danish, Swedish & Finnish are a plus',
      'Fluent English. A second language (German) is useful',
      'German (C1) is a plus, fluent English a must',
    ];
    expect(askedIn(lines)).toEqual(lines.map((line) => [line]));
  });

  it('are still those it needs beside one it would only like', () => {
    expect(asked('Fluent German and English; French is a plus')).toEqual(['German']);
    expect(asked('Fluent German and English (French is a plus)')).toEqual(['German']);
    expect(asked('Native German. French is a plus')).toEqual(['German']);
    expect(asked('Fluent Danish, German is a plus')).toEqual(['Danish']);
    expect(asked('Fluent English and Danish, other languages are a plus')).toEqual(['Danish']);
    expect(asked('Fluent German, ideally living in Kelpwick')).toEqual(['German']);
    expect(asked('Fluent in Norwegian and Danish (native preferred)')).toEqual([
      'Norwegian',
      'Danish',
    ]);
    // “Plus” as another “and”, or as “also”.
    expect(asked('Plus, you speak fluent German')).toEqual(['German']);
    expect(asked('Plus: you speak fluent German')).toEqual([]);
    expect(asked('Fluent German plus English')).toEqual(['German']);
    expect(asked('Fluent German, plus experience in sales')).toEqual(['German']);
    expect(asked('Fluent German at C1 level plus good English skills')).toEqual(['German']);
    // Beside one that's only liked, whatever stands between them.
    for (const line of [
      'Fluent German, French a plus',
      'Fluent German, French nice to have',
      'Fluent German, French optional',
      'Fluent in German and ideally English',
      'Fluent in German and English and preferably French',
      // Insisting on it isn't saying it's not needed.
      'Fluent German is not only required but essential',
      'Fluent German is not just required, it is essential',
      'Fluent German is not optional',
      // Words that are liked things elsewhere, and here are something else.
      'Fluent German and experience in asset management',
      'Fluent German for our asset management team',
      'Fluent German for an asset management team',
      'Fluent German to welcome guests',
      'You speak German and welcome our guests',
      'Fluent German to help our valued customers',
      'Fluent German and a bonus scheme',
      'Fluent German to handle benefit claims',
      // Each half of an “and” says its own.
      'Fluent German is a must and English is an advantage',
      'Fluent German is required and French would be an asset',
      'Fluent German is essential and French is a plus',
      'Fluent German required and English preferred',
      'French is not required and fluent German is essential',
      'French is a plus and fluent German is required',
      'Fluent German and experience with charts would be an advantage',
      'You speak fluent German and knowledge of French is an advantage',
      'You speak fluent German and knowledge of French is highly valued',
      'Fluent German is required for this role and French would be an asset',
      'Fluent German is a requirement and other languages are an advantage',
      'Fluent German required; ideally, you have sales experience',
    ]) {
      expect([line, ...asked(line)]).toEqual([line, 'German']);
    }
    // Past its “and”, a list goes no further than the comma.
    expect(asked('Fluent in German and English, French is a plus')).toEqual(['German']);
    expect(asked('Fluent in German and English, Dutch is an advantage')).toEqual(['German']);
    // A bracket says it of what's named last before it, one or a list, and in its own clause.
    expect(asked('Fluent German (C1) and French (nice to have)')).toEqual(['German']);
    expect(asked('Fluent German (required) and French (a plus)')).toEqual(['German']);
    expect(asked('Fluent German and French (a plus)')).toEqual([]);
    expect(asked('Fluent German; references (optional)')).toEqual(['German']);
    // A bracket that goes on to something else isn't about the language.
    expect(asked('Fluent German (we offer a relocation bonus and a berth)')).toEqual(['German']);
    expect(asked('Fluent German while French is a plus')).toEqual(['German']);
    expect(asked('Fluent German whereas French is a plus')).toEqual(['German']);
    expect(asked('Fluent German but French is a plus')).toEqual(['German']);
    // What it's first named for counts: a team's or a market's name after it doesn't.
    expect(asked('Fluent English. German is a plus, as our German crews speak it')).toEqual([]);
  });

  it('are none of several where one will do', () => {
    const lines = [
      'Fluent in French or German',
      'Fluent in French, German or Italian',
      'Fluent in German (C1) or French (C1)',
      'Fluent in German (written and spoken) or French',
      'Fluent in German (C1), French (C1) and/or another language',
      'Fluent French and/or German',
      'Fluent in English and Swedish or Spanish',
      'Fluent in Swedish or Danish and English',
      'Fluent in French or in German',
      'Fluent French or fluent German',
      'Native French or native German',
      'Fluent French or a Nordic language',
      'Fluent French or any other Nordic language',
      'Fluent English or Spanish',
      'Fluent Czech/Slovak',
      'You speak German or another European language',
      'Fluent Portuguese or additional languages',
      'Fluent in Spanish, Arabic, or Persian (Farsi)',
      'Fluent English and one Nordic language (Swedish, Norwegian, or Danish)',
      'Proficient in another language (Spanish, German, Italian)',
      'Fluent in a Nordic language, such as Swedish and Danish',
      'Fluent in one of Swedish, Danish, Finnish',
      'Fluency in one or more of the following languages: Swedish, Danish, Finnish',
      'Fluent in any of the following languages: Swedish, Danish, Finnish',
      'Fluent in either of these: Swedish, Danish',
      'Fluent in some of these: Swedish, Danish',
      'Fluent in two or more of the following: Swedish, Danish, Finnish',
      'Fluent in at least one additional language: Swedish, Danish, Finnish',
      'Fluent in English and one other European language: Swedish, Danish, Finnish',
      'Fluent in more languages, including Swedish, Danish',
      'Fluent in more languages, particularly Swedish, Danish',
      'Fluent in more languages, especially Swedish, Danish',
      'Fluent in a Nordic language (e.g. Swedish, Danish)',
      'Fluent in more tongues, e.g. Swedish, Danish',
    ];
    expect(askedIn(lines)).toEqual(lines.map((line) => [line]));
    expect(asked('Fluent in languages such as Swedish')).toEqual(['Swedish']);
    // “Such as” before how well they're spoken is of something else.
    for (const line of [
      'Excellent communication skills, including fluent German and English',
      'Strong skills such as writing. Fluent German and English',
      'Especially strong communicator, fluent in German and English',
    ]) {
      expect([line, ...asked(line)]).toEqual([line, 'German']);
    }
    // Two names of one language are no choice, but for one more of any.
    expect(asked('Fluent in Mandarin/Chinese')).toEqual(['Chinese']);
    expect(asked('Fluent in Farsi/Persian')).toEqual(['Persian']);
    expect(asked('Fluent in Tagalog or Filipino')).toEqual(['Filipino']);
    expect(asked('Fluent in Mandarin (HSK 5) or Chinese')).toEqual(['Chinese']);
    // Only what the “or” is between.
    expect(asked('Fluent German (C1) and French (B2) or Italian (B2)')).toEqual(['German']);
    expect(asked('Fluent in Tagalog or another Asian language')).toEqual([]);
    expect(asked('Fluent in two languages (Swedish and Danish)')).toEqual(['Swedish', 'Danish']);
  });

  /** Each of these said as one thing, the first letter a capital. */
  const said = (...parts: string[]) => {
    const line = parts.join('');
    return line.charAt(0).toUpperCase() + line.slice(1);
  };

  it('are the one it needs beside one it would like, whatever joins the two', () => {
    const needed = [
      ...['fluent German', 'fluent in German', 'you speak fluent German', 'fluent German (C1)'],
      ...['fluent German is required', 'fluent German required', 'fluent German is a must'],
      ...['fluent German and English', 'fluent German (C1) and English (C1)'],
      ...['proficient in German', 'proficient in German and fluent in English'],
    ];
    const alone = [
      ...[
        'French is a plus',
        'French is an advantage',
        'French is preferred',
        'French is optional',
      ],
      ...['French is nice to have', 'French is not required', 'French is welcome'],
      ...['French would be an asset', 'French would be nice', 'other languages are a plus'],
      ...['knowledge of French is an advantage', 'experience at sea would be an advantage'],
      ...['any other European language is a plus', 'French is considered an advantage'],
      ...['French can be an advantage', 'French will be seen as a plus'],
    ];
    // With no verb of its own, one after a bare “and” could be said of both: “German and French a
    // plus”. And one that opens with “ideally” can go on to all that follows.
    const short = ['French a plus', 'French preferred', 'French nice to have', 'French (a plus)'];
    const opens = ['ideally French', 'preferably French'];
    // Said of something else, in as few words.
    const ofElse = [
      ...['experience not required', 'degree not required', 'experience preferred'],
      ...['(experience not required)', '(other languages welcome)', '(other languages a plus)'],
    ];
    const joins = ['; ', '. ', ', ', ', and ', ' but ', ', but ', ' - ', ' – ', ' while '];
    const wrong: string[] = [];
    let count = 0;
    const check = (line: string) => {
      count += 1;
      const languages = asked(line);
      if (languages.join() !== 'German') wrong.push(`${line}: ${languages.join(', ')}`);
    };
    for (const one of needed) {
      for (const other of ofElse) {
        for (const join of other.startsWith('(') ? [' '] : joins) check(said(one, join, other));
      }
      for (const other of [...alone, ...short, ...opens]) {
        for (const join of joins) check(said(one, join, other));
        if (!short.includes(other)) check(said(one, ' and ', other));
        if (opens.includes(other)) continue;
        for (const join of [...joins, ' and ']) check(said(other, join, one));
      }
    }
    expect(wrong).toEqual([]);
    expect(count).toBeGreaterThan(3000);
  });

  it('are none where the one it names is only liked, whatever sets the words for it apart', () => {
    const wrong: string[] = [];
    for (const one of [
      'fluent German',
      'fluent in German',
      'German (fluent)',
      'fluent German (C1)',
    ]) {
      for (const liked of [
        ...[
          'a plus',
          'a strong plus',
          'an advantage',
          'an asset',
          'a bonus',
          'preferred',
          'desirable',
        ],
        ...['highly preferred', 'optional', 'nice to have', 'not required', 'welcome'],
      ]) {
        for (const [before, after] of [
          ...[[' '], [', '], [' - '], [' – '], [': '], [' is '], [' (', ')']],
        ]) {
          const line = said(one, before ?? '', liked, after ?? '');
          if (asked(line).length > 0) wrong.push(line);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
