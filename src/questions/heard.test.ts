import { describe, expect, it } from 'vitest';
import { QUESTION_SET } from '../engine/question-set';
import { ASKED_IN_OTHER_LANGUAGES, HEARD_ASKED } from '../engine/question-set-languages';
import { heardOn, heardOption, howHeardIn } from './heard';
import { HOW_HEARD_ELSEWHERE, OPTIONS_ELSEWHERE, type OptionWordings } from './heard-languages';
import { SAMPLE_QUESTIONS } from './sample-set';

const options = (...labels: string[]) => labels.map((label) => ({ label }));

describe('where fillfree found a job, as a form asks it', () => {
  it('says an employer’s own board is their careers page, and finds the option that says so', () => {
    const heard = heardOn('greenhouse');
    expect(heardOn('careers')).toBe(heard);
    expect(heard?.words.en).toBe('Your careers page');
    expect(
      heard &&
        heardOption(
          options('A friend or colleague', 'A job board', 'Northwind’s own site', 'Somewhere else'),
          heard,
        ),
    ).toEqual({ label: 'Northwind’s own site' });
    expect(heard && heardOption(options('LinkedIn', 'Company Website', 'Other'), heard)).toEqual({
      label: 'Company Website',
    });
  });

  it('names a feed by its name, or the job boards’ option where the form doesn’t name it', () => {
    const heard = heardOn('hn-who-is-hiring');
    expect(heard?.words.en).toBe('Hacker News');
    expect(heard && heardOption(options('LinkedIn', 'Hacker News', 'Job board'), heard)).toEqual({
      label: 'Hacker News',
    });
    expect(heard && heardOption(options('LinkedIn', 'A job board', 'Referral'), heard)).toEqual({
      label: 'A job board',
    });
    expect(heardOn('remote-ok')?.words.en).toBe('Remote OK');
    expect(heardOn('himalayas')?.words.en).toBe('Himalayas');
    expect(heardOn('new-grad')?.words.en).toBe('GitHub');
    expect(heardOn('startup-jobs')?.words.en).toBe('Startup Jobs');
    expect(heardOn('work-at-a-startup')?.words.en).toBe('Work at a Startup');
  });

  it('picks Startup Jobs however a list writes it, before any job board', () => {
    const heard = heardOn('startup-jobs');
    for (const label of ['Startup Jobs', 'startup.jobs', 'StartupJobs']) {
      const options = [{ label: 'Job board' }, { label }];
      expect(heard && heardOption(options, heard)).toEqual({ label });
    }
  });

  it('picks Work at a Startup, or else Y Combinator, whose it is, before any job board', () => {
    const heard = heardOn('work-at-a-startup');
    for (const label of [
      'Work at a Startup',
      'WorkAtAStartup.com',
      'Y Combinator',
      'YCombinator',
    ]) {
      const options = [{ label: 'Job board' }, { label }];
      expect(heard && heardOption(options, heard)).toEqual({ label });
    }
    const both = options('Y Combinator', 'Work at a Startup');
    expect(heard && heardOption(both, heard)).toEqual({ label: 'Work at a Startup' });
  });

  it('says nothing it can’t: an unknown source, or a list with no option that fits', () => {
    expect(heardOn('a-page-they-saved')).toBeUndefined();
    const heard = heardOn('lever');
    expect(
      heard && heardOption(options('A friend', 'A recruiter', 'Other'), heard),
    ).toBeUndefined();
  });
});

describe('where they found the job, asked in another language', () => {
  const asked = Object.entries(HEARD_ASKED);

  it('is read in each language fillfree writes in, as that language', () => {
    const read = asked.flatMap(([language, questions]) =>
      questions.map((question) => [question, language] as const),
    );
    expect(read.map(([question]) => [question, howHeardIn(question.toLowerCase())])).toEqual(read);
  });

  it('has a question for every wording, so none is there unchecked', () => {
    const unmatched = Object.entries(HOW_HEARD_ELSEWHERE).flatMap(([language, wordings]) =>
      wordings
        .filter(
          (wording) =>
            !HEARD_ASKED[language as keyof typeof HEARD_ASKED].some((question) =>
              wording.test(question.toLowerCase()),
            ),
        )
        .map((wording) => `${language}: ${wording.source}`),
    );
    expect(unmatched).toEqual([]);
  });

  it('leaves every English question in English, in the set and the sample set', () => {
    const english = [
      ...QUESTION_SET.filter((row) => !ASKED_IN_OTHER_LANGUAGES.includes(row)).map(([q]) => q),
      ...SAMPLE_QUESTIONS.filter(({ language }) => language === 'en').map(({ asked }) => asked),
    ];
    expect(english.length).toBeGreaterThan(300);
    const elsewhere = english.filter(
      (question) => (howHeardIn(question.toLowerCase()) ?? 'en') !== 'en',
    );
    expect(elsewhere).toEqual([]);
  });
});

/**
 * A list's options in each other language, in my own words, by what each names
 * (`OPTIONS_ELSEWHERE`), and two that name none of it.
 */
const LISTS: Readonly<
  Record<keyof typeof OPTIONS_ELSEWHERE, Record<keyof OptionWordings | 'none', string[]>>
> = {
  de: {
    careers: ['Karriereseite von Northwind'],
    company: ['Unternehmenswebsite', 'Website des Unternehmens'],
    website: ['Homepage'],
    board: ['Online-Jobbörse'],
    online: ['Internet'],
    none: ['Empfehlung', 'Sonstiges'],
  },
  fr: {
    careers: ['Site carrières de Northwind'],
    company: ['Site internet de l’entreprise'],
    website: ['Site web'],
    board: ['Site d’emploi'],
    online: ['En ligne'],
    none: ['Cooptation', 'Autre'],
  },
  es: {
    careers: ['Trabaja con nosotros'],
    company: ['Web de la empresa'],
    website: ['Página web'],
    board: ['Portal de empleo'],
    online: ['En línea'],
    none: ['Recomendación', 'Otro'],
  },
  nl: {
    careers: ['Werken bij Northwind'],
    company: ['Website van het bedrijf'],
    website: [],
    board: ['Vacaturesite'],
    online: ['Internet'],
    none: ['Via een kennis', 'Anders'],
  },
  pt: {
    careers: ['Página de carreiras'],
    company: ['Site da empresa'],
    website: [],
    board: ['Site de vagas'],
    online: ['Online'],
    none: ['Indicação', 'Outro'],
  },
  it: {
    careers: ['Sezione Lavora con noi'],
    company: ['Sito aziendale'],
    website: ['Sito web'],
    board: ['Portale di annunci di lavoro'],
    online: ['In rete'],
    none: ['Passaparola', 'Altro'],
  },
  sv: {
    careers: ['Karriärsidan'],
    company: ['Företagets webbplats'],
    website: ['Hemsida'],
    board: ['Jobbsajt'],
    online: ['Nätet'],
    none: ['Tips från en vän', 'Annat'],
  },
  no: {
    careers: ['Karrieresiden'],
    company: ['Selskapets nettside'],
    website: ['Nettside'],
    board: ['Jobbportal'],
    online: ['Nettet'],
    none: ['Tips fra en venn', 'Annet'],
  },
  da: {
    careers: ['Karrieresiden'],
    company: ['Virksomhedens hjemmeside'],
    website: ['Hjemmeside'],
    board: ['Jobportal'],
    online: ['Nettet'],
    none: ['Anbefaling', 'Andet'],
  },
};

describe('where they found the job, as a list’s option in another language says it', () => {
  const lists = Object.entries(LISTS);
  const employer = heardOn('greenhouse');
  const feed = heardOn('hn-who-is-hiring');
  const found = (labels: readonly string[], heard: typeof employer) =>
    heard && heardOption(options(...labels), heard)?.label;

  it('finds the employer’s careers page, else its website, else a website, never a job board', () => {
    for (const [, { careers, company, website, board, online, none }] of lists) {
      const [first = '', last = ''] = none;
      for (const each of careers) {
        expect(found([first, ...board, ...company, each, ...website, last], employer)).toBe(each);
      }
      for (const each of company) {
        expect(found([first, ...board, each, ...website, last], employer)).toBe(each);
      }
      for (const each of website) {
        expect(found([first, ...board, each, last], employer)).toBe(each);
      }
      // A job board, or online, isn't where they found it.
      expect(found([first, ...board, ...online, last], employer)).toBeUndefined();
    }
  });

  it('finds a job board for a feed’s job, else online, never the employer’s own page', () => {
    for (const [, { careers, company, website, board, online, none }] of lists) {
      const [first = '', last = ''] = none;
      const theirs = [...careers, ...company, ...website];
      for (const each of board) {
        expect(found([first, ...theirs, each, ...online, last], feed)).toBe(each);
      }
      for (const each of online) {
        expect(found([first, ...theirs, each, last], feed)).toBe(each);
      }
      expect(found([first, ...theirs, last], feed)).toBeUndefined();
    }
  });

  it('says nothing where no option fits', () => {
    for (const [, { none }] of lists) {
      expect(found(none, employer)).toBeUndefined();
      expect(found(none, feed)).toBeUndefined();
    }
  });

  it('has an option for every wording, so none is there unchecked', () => {
    const said = (label: string) => label.toLowerCase().replace(/[‘’]/g, "'");
    const unmatched = Object.entries(OPTIONS_ELSEWHERE).flatMap(([language, wordings]) =>
      Object.entries(wordings).flatMap(([thing, patterns]: [string, readonly RegExp[]]) =>
        patterns
          .filter(
            (pattern) =>
              !LISTS[language as keyof typeof LISTS][thing as keyof OptionWordings].some((label) =>
                pattern.test(said(label)),
              ),
          )
          .map((pattern) => `${language} ${thing}: ${pattern.source}`),
      ),
    );
    expect(unmatched).toEqual([]);
  });
});
