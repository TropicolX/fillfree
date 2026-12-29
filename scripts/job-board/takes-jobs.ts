import { plainWords } from '../../src/feed/plain-words';
import { seenOf } from './page-heading';

/*
 * Whether a site takes other companies' jobs, by what its front page has to press: a job board or an
 * agency has "Post a job", or a way in for employers beside one for who's looking for work.
 */

/** What there is to press on a page, with what's in it: a picture too, as often as not. */
const PRESSED =
  /<(a|button)(?![\w-])(?:[^<>"']|"[^"<]*"|'[^'<]*')*>((?:(?!<(?:a|button)(?![\w-]))[\s\S]){0,4000}?)<\/\1\s*>/gi;
/** What's beside its words, or between them: an arrow, "Post a job (free)", "Bewerber:innen". */
const NO_WORDS = /[^\p{L}'’]+/gu;

const only = (...words: readonly string[]) => new RegExp(`^(?:${words.join('|')})$`, 'iu');
/** What asks for a company's job. */
const POSTS = only(
  '(?:advertise|list|post) (?:a|your) (?:free )?(?:job|opening|position|vacancy)(?: (?:for )?free)?',
  'post jobs',
  '(?:i want to )?hire talent',
  '(?:jetzt )?stellen?(?:angebote?|anzeigen?)? (?:aufgeben|inserieren|schalten)',
  'plaats (?:een |je )?vacature|vacature plaatsen',
  "(?:déposer|publier) une offre(?: d['’]emploi)?",
  'publicar (?:una )?(?:oferta(?: de (?:empleo|trabajo))?|vacante|vaga)',
  'dodaj (?:ofertę|ogłoszenie)(?: pracy)?',
);
/**
 * The way in for companies. An insurer has one too, for those whose people it insures, with no way
 * in for who's looking beside it.
 */
const EMPLOYERS = only(
  "(?:for |i['’]m an )?employers?",
  '(?:für )?arbeitgeber(?: ?innen)?',
  '(?:voor )?werkgevers?',
  '(?:pour les )?(?:employeurs|recruteurs)',
  '(?:dla )?pracodawc(?:y|ów)',
);
const SEEKERS = only(
  "(?:for |i['’]m a )?(?:candidates?|job ?seekers?)",
  '(?:für )?(?:bewerber(?: ?innen)?|jobsuchende|kandidat(?:en| ?innen))',
  '(?:voor )?(?:kandidaten|werkzoekenden)',
  '(?:pour les )?candidats',
  '(?:dla )?kandydat(?:a|ów)',
);

/** Whether a front page asks other companies for their jobs. */
export function takesJobs(page: string): boolean {
  const pressed = [...seenOf(page).matchAll(PRESSED)].map(([, , inside = '']) =>
    plainWords(inside).replace(NO_WORDS, ' ').trim(),
  );
  const has = (what: RegExp) => pressed.some((words) => what.test(words));
  return has(POSTS) || (has(EMPLOYERS) && has(SEEKERS));
}
