import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { LANGUAGE_NAMES, languagesSpoken } from './spoken';
import { languageNamed, LANGUAGES } from './words';

/** The languages someone speaks, by what their profile lists: a name, or a name and how well. */
const spoken = (listed: (string | [string, string])[], writtenIn?: string) => {
  const { languages } = Profile.parse({
    id: 'p',
    createdAt: 0,
    updatedAt: 0,
    name: 'Pilotage roles',
    languages: listed.map((each, at) => {
      const [name, proficiency] = typeof each === 'string' ? [each, ''] : each;
      return { id: String(at), name, proficiency };
    }),
  });
  return [...languagesSpoken({ languages }, writtenIn)];
};

describe('the languages someone could work in', () => {
  it('are those their profile lists, by the name a posting has for each', () => {
    expect(spoken(['English', 'Norwegian'])).toEqual(['English', 'Norwegian']);
    expect(spoken(['Mandarin', 'Farsi', 'Tagalog'])).toEqual(['Chinese', 'Persian', 'Filipino']);
    expect(spoken(['Brazilian Portuguese', 'norwegian bokmål', 'Chinese (Simplified)'])).toEqual([
      'Portuguese',
      'Norwegian',
      'Chinese',
    ]);
    expect(spoken(['German and Dutch'])).toEqual(['Dutch', 'German']);
  });

  it('are known by their own names, and by those of the language the profile is written in', () => {
    expect(spoken(['Deutsch', 'Français (langue maternelle)', 'svenska'])).toEqual([
      'German',
      'French',
      'Swedish',
    ]);
    expect(spoken(['日本語ネイティブ', '精通中文'])).toEqual(['Japanese', 'Chinese']);
    expect(spoken(['Allemand', 'Espagnol'], 'French')).toEqual(['French', 'German', 'Spanish']);
    // Not one that only has a name in it: "Danska" isn't "dansk", and no one speaks "Finnishing".
    expect(spoken(['Danska', 'Finnishing'])).toEqual([]);
    expect(spoken(['Danska'], 'Swedish')).toEqual(['Swedish', 'Danish']);
  });

  it('are none they’ve only begun, in whatever words, but the one they wrote it in', () => {
    const begun = [
      'A1',
      'A2 (Goethe-Institut)',
      'Basic',
      'Basics',
      'Beginner',
      'Beginners’ course',
      'Elementary proficiency',
      'Limited working proficiency',
      'Still learning',
      'Novice',
      'Grundkenntnisse',
      'Grundlagen',
      'Anfänger',
      'Anfängerin',
      'Basiskennis',
      'Débutant',
      'Débutante',
      'Élémentaire',
      'Niveau limité',
      'Compétence professionnelle limitée',
      'Notions',
      'Básico',
      'Básica',
      'Conocimientos básicos',
      'Elemental',
      'Noções básicas',
      'Noções',
      'Iniciante',
      'Principiante',
      'Elementare',
      'Grundläggande',
      'Nybörjare',
      'Grunnleggende',
      'Begynner',
      'Grundlæggende',
      'Begynder',
    ];
    // Named as a posting names it, so it's known for a language whatever the words are in.
    for (const each of begun) expect([each, spoken([['German', each]])]).toEqual([each, []]);
    expect(spoken(['German (A2)'])).toEqual([]);
    expect(spoken([['Allemand', 'Débutant']], 'French')).toEqual(['French']);
    expect(spoken([['German', 'A2']], 'German')).toEqual(['German']);
    expect(spoken([['German', 'B1']])).toEqual(['German']);
    expect(spoken([['German', 'Professional working proficiency']])).toEqual(['German']);
  });

  it('have Chinese among them for someone who speaks Cantonese, and not the other way round', () => {
    expect(spoken(['Cantonese'])).toEqual(['Cantonese', 'Chinese']);
    expect(spoken(['Mandarin'])).toEqual(['Chinese']);
  });

  it('can be any a posting asks for, by what it calls itself', () => {
    for (const language of new Set(LANGUAGES.map(languageNamed))) {
      const itself = LANGUAGE_NAMES[language]?.[1] ?? '';
      expect([itself, ...spoken([itself])]).toContain(language);
    }
  });
});
