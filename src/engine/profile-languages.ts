import { LETTER } from '../questions/wording';
import type { ProfileTopic } from './classify';
import { namesAnEntry } from './entry-groups';
import { madeOf, WHETHER, WHOSE, word, wordsOf } from './label-words';

/*
 * How forms in other languages ask for what's in a profile's contact details, in the languages a
 * job board has its own forms in: those fillfree writes in, with Finnish, Polish and Czech. Each is
 * a whole label ("Vorname"), never words within a longer one: an employer's own question can name a
 * town or a phone and ask something else about it. An email isn't here, as it's known by its words
 * alone (`asksEmail`); nor a country, as the profile's is in English; nor a street address, which
 * the profile hasn't.
 */

type Wordings = Partial<Record<ProfileTopic, string>>;

const GERMAN: Wordings = {
  'first-name': 'vornamen?|vorname\\(n\\)',
  'last-name': 'nachname|familienname|zuname',
  'full-name': 'vor- (und|&) (nach|zu|familien)name|vorname,? (und )?nachname|vollständiger name',
  phone:
    'telefon|telefonn(umme)?r\\.?|handy|handynummer|mobil|mobiltelefon|mobil(funk)?nummer|rufnummer',
  city: 'ort|wohnort|stadt',
  location: 'aktueller (wohnort|standort)',
  'postal-code': 'plz|postleitzahl',
};

const FRENCH: Wordings = {
  'first-name': 'prénoms?|prénom\\(s\\)',
  'last-name': 'nom de famille',
  'full-name': 'nom complet|noms? (et|&) prénoms?|prénoms? (et|&) noms?',
  phone: '(numéro de |n° de )?téléphone( portable| mobile)?|numéro de portable',
  city: 'ville( de résidence)?',
  location: 'lieu( de résidence)?|localisation( actuelle)?',
  'postal-code': 'code postal',
};

const SPANISH: Wordings = {
  'first-name': 'nombres|nombre\\(s\\)|nombre de pila|primer nombre',
  'last-name': 'apellidos?|apellido\\(s\\)',
  'full-name': 'nombre completo|nombres? y apellidos?',
  phone: '(número de )?tel[ée]fono( móvil| celular| de contacto)?|(número de )?(móvil|celular)',
  city: 'ciudad( de residencia)?|localidad',
  location: 'ubicación( actual)?|lugar de residencia',
  'postal-code': 'código postal',
};

const DUTCH: Wordings = {
  'first-name': 'voornaam|voornamen',
  'last-name': 'achternaam|familienaam',
  'full-name': 'volledige naam|voor- en achternaam|voornaam en achternaam',
  phone: 'telefoon|(mobiel )?telefoonnummer|mobiel|mobiele? nummer|gsm(-?nummer)?',
  city: 'woonplaats|plaats|stad',
  location: 'locatie|huidige (locatie|woonplaats)',
};

const PORTUGUESE: Wordings = {
  'first-name': 'primeiro nome|nome próprio',
  'last-name': 'sobrenome|último nome',
  'full-name': 'nome completo|nome e (sobrenome|apelido)',
  phone: '(número de )?(telefone|celular|telemóvel)( celular| de contato| de contacto)?',
  city: 'cidade( de residência)?|localidade',
  location: 'localização( atual)?',
  'postal-code': 'cep',
};

const ITALIAN: Wordings = {
  'last-name': 'cognome',
  'full-name': 'nome (e|ed|&) cognome|cognome e nome|nome completo',
  phone: '(numero di )?(telefono|cellulare)|recapito telefonico',
  city: 'città( di residenza)?|comune di residenza',
  location: 'luogo( di residenza)?',
  'postal-code': 'cap|codice postale',
};

const SWEDISH: Wordings = {
  'first-name': 'förnamn',
  'last-name': 'efternamn',
  'full-name': 'fullständigt namn|för- och efternamn',
  phone: 'telefon|mobil|mobiltelefon|(telefon|mobil)nummer',
  city: 'bostadsort|hemort|postort',
  location: 'plats|nuvarande ort',
  'postal-code': 'postnummer',
};

/** Norwegian and Danish, which write most of these alike. */
const NORWEGIAN_AND_DANISH: Wordings = {
  'first-name': 'fornavn',
  'last-name': 'etternavn|efternavn',
  'full-name': 'fullt navn|fulde navn|for- og (etter|efter)navn',
  phone: 'mobiltelefon|(telefon|mobil)nummer|tlf\\.?',
  city: 'bosted|poststed',
  location: 'sted|bopæl',
  'postal-code': 'postnr\\.?',
};

const FINNISH: Wordings = {
  'first-name': 'etunimi|etunimet',
  'last-name': 'sukunimi',
  'full-name': 'koko nimi|etu- ja sukunimi',
  phone: '(matka)?puhelin|(matka)?puhelinnumero',
  city: 'kaupunki|paikkakunta|asuinpaikka',
  location: 'sijainti|asuinpaikkakunta',
  'postal-code': 'postinumero',
};

const POLISH: Wordings = {
  'first-name': 'imię|imiona|imię \\(imiona\\)',
  'last-name': 'nazwisko',
  'full-name': 'imię i nazwisko',
  phone: '(nr|numer) telefonu|telefon (kontaktowy|komórkowy)',
  city: 'miasto|miejscowość',
  location: 'lokalizacja|miejsce zamieszkania',
  'postal-code': 'kod pocztowy',
};

const CZECH: Wordings = {
  'first-name': 'křestní jméno',
  'last-name': 'příjmení',
  'full-name': 'jméno a příjmení|celé jméno',
  phone: 'telefonní číslo|mobilní telefon',
  city: 'město|obec',
  location: 'umístění|bydliště|místo bydliště',
  'postal-code': 'psč',
};

/** "Your", before any of those: "Deine E-Mail-Adresse", "Votre prénom". */
const YOUR =
  '(?:(?:deine?|ihre?|votre|ton|ta|tu|su|je|jouw|uw|(?:[oa] )?(?:teu|tua|seu|sua)|(?:(?:il|la) )?(?:tuo|tua|suo|sua)|din|ditt|dit|twoje|twój|vaše|váš) )?';
const WHOLE = (names: string) => new RegExp(`^${YOUR}(?:${names})(?: \\(${WHETHER}\\))?$`, 'u');

const TOPICS = [
  'full-name',
  'first-name',
  'last-name',
  'phone',
  'postal-code',
  'city',
  'location',
] as const satisfies readonly ProfileTopic[];

/** Each detail with every label that asks for it. */
export const DETAILS_ELSEWHERE: readonly (readonly [ProfileTopic, readonly RegExp[]])[] =
  TOPICS.map((topic) => [
    topic,
    [
      GERMAN,
      FRENCH,
      SPANISH,
      DUTCH,
      PORTUGUESE,
      ITALIAN,
      SWEDISH,
      NORWEGIAN_AND_DANISH,
      FINNISH,
      POLISH,
      CZECH,
    ].flatMap(({ [topic]: names }) => (names === undefined ? [] : [WHOLE(names)])),
  ]);

/** An email, in one word with its "e". */
const EMAIL = [
  'e?mail(?:adresse?|adressen|adres|adresa|ov[áé])?|mejl(?:adress)?|epost(?:adresse?)?',
  'courriel|correo|sähköposti(?:osoite)?',
];
/** An address or a post, of any kind. */
const POST = ['adress[ea]?|adres[ay]?|address|indirizzo|dirección|endereço|posta|courrier|correio'];
/** What makes one of those an email; by itself it's a trade or a subject. */
const ELECTRONIC = word(['électronique|electrónic[oa]|eletr[ôó]nico|elettronic[oa]']);
/** What a label for one has besides: whose, and which. */
const BESIDE_EMAIL = word([
  ...WHOSE,
  ...POST,
  'd[ei]?|il|el|la|l|o|a',
  'contact|kontakt|contact?o|contat?to|private?|privée?|privad[oa]|persönliche|personnel(?:le)?',
  'personale?|pessoal|persoonlijke?|personlig',
  WHETHER,
]);
const AN_EMAIL = word(EMAIL);
const AN_EMAIL_OR_POST = word([...EMAIL, ...POST]);

/** Whether a label asks for an email and nothing else, whatever order its words come in. */
export function asksEmail(label: string): boolean {
  // "E-Mail" is one word, though it's written as two.
  const asked = wordsOf(label.replace(/(?<!\p{L})e[-‐‑–\s]{0,3}(?=mail|post)/gu, 'e'));
  const others = asked.filter((each) => !ELECTRONIC.test(each));
  const electronic = others.length < asked.length;
  return madeOf(others, electronic ? AN_EMAIL_OR_POST : AN_EMAIL, BESIDE_EMAIL);
}

/** The two halves of a name in words that say so only beside each other, as Personio has them. */
const HALVES: readonly (readonly [first: RegExp, last: RegExp])[] = (
  [
    ['first', 'last'],
    ['voor', 'achter'],
    ['primeiro', 'último'],
    ['första', 'sista'],
    ['første', 'sidst|sidste|siste'],
    ['první', 'poslední'],
  ] as const
).map(([first, last]) => [WHOLE(first), WHOLE(last)]);

/**
 * A name asked for in one word: all of it by itself, and the half the box beside it doesn't ask
 * for, as "Name" beside "Vorname" is the last name and "Nombre" beside "Apellidos" the first.
 */
const NAME = WHOLE('name|noms?|nombre|nome|naam|namn|navn|nimi|jméno');
/** One of two surnames, as Spanish has them: with a box for the other, which is which is theirs. */
const ONE_SURNAME = WHOLE('primer apellido|apellido (?:paterno|1)');
const OTHER_SURNAME = WHOLE('segundo apellido|apellido (?:materno|2)');
/** A surname in Portugal and a nickname in Brazil, whose surname is "sobrenome". */
const APELIDO = WHOLE('apelidos?');

const namesOf = (topic: ProfileTopic) =>
  DETAILS_ELSEWHERE.find(([each]) => each === topic)?.[1] ?? [];
const FIRST_NAMES = [...namesOf('first-name'), WHOLE('first name|given name|forename')];
const LAST_NAMES = [...namesOf('last-name'), ONE_SURNAME, WHOLE('last name|surname|family name')];

/**
 * Which part of a name a label asks for, by the labels it's among, or the whole of it. All are
 * lower case, less any mark after them.
 */
export function nameAsked(
  asked: string,
  labels: readonly string[],
): 'first-name' | 'last-name' | 'full-name' | undefined {
  const among = (...names: readonly RegExp[]) =>
    labels.some((label) => names.some((name) => name.test(label)));
  for (const [first, last] of HALVES) {
    if (first.test(asked) && among(last)) return 'first-name';
    if (last.test(asked) && among(first)) return 'last-name';
  }
  if (ONE_SURNAME.test(asked)) return among(OTHER_SURNAME) ? undefined : 'last-name';
  const first = among(...FIRST_NAMES);
  const last = among(...LAST_NAMES);
  if (APELIDO.test(asked)) return !last && (first || among(NAME)) ? 'last-name' : undefined;
  if (!NAME.test(asked)) return undefined;
  if (first === (last || among(APELIDO))) return 'full-name';
  return first ? 'last-name' : 'first-name';
}

/**
 * Someone other than the person applying, as `SOMEONE_ELSE` has it in English: whoever to call in
 * an emergency, a reference, a contact, a spouse, a manager, whoever referred them. Many of these
 * words mean something else too: "recommandé" is said of a file that's better sent than not.
 */
export const SOMEONE_ELSEWHERE = new RegExp(
  `(?<!${LETTER})(?:${[
    'notfall|ansprechpartner|kontaktperson|referenz(?!nummer)|angehörige|empfohlen (von|durch)',
    'ehepartner|ehegatt|vorgesetzte|erziehungsberechtigt|gesetzliche\\p{L}* vertret',
    'urgence|personne (de contact|à (contacter|prévenir))|référent(?!iel)|conjoint(?!ement| analysis)|coopté',
    "recommandée?s? par|(vous|t[’']) ?a recommandé|supérieur hiérarchique",
    'références?|(représentant|tuteur) légal',
    'emergencia|persona de contacto|referencias?|(un|del?|algún|su|tu) familiar',
    'familiares|(representante|tutor) legal',
    'recomendad[oa]s? por|(te|le) recomendó|cónyuge',
    'noodgeval|noodcontact|contactpersoon|referentie(?!nummer)|aanbevolen door|leidinggevende',
    'wettelijke? vertegenwoordiger|voogd',
    'emergência|pessoa de contac?to|referências?|(um|do) familiar|indicado por|quem (te )?indicou',
    'cônjuge|responsável legal',
    'emergenza|persona di riferimento|segnalato da|coniuge|rappresentante legale|tutore(?!d)',
    'nödfall|nödkontakt|anhörig|referens(?!nummer)|rekommenderad av|närmaste chef',
    'vårdnadshavare|målsman',
    'nødstilfelle|nødkontakt|referanse(?!nummer)|anbefale?t a[fv]|nærmeste leder',
    'foresatt|værge',
    'hätätapau|lähiomai|suosittelij|yhteyshenkilö|puoliso|esihenkilö|huoltaja',
    'nagłym wypadku|osoba kontaktowa|referencj|polecając|małżon|przełożon',
    'opiekun prawny|przedstawiciel ustawowy',
    'nouzov|kontaktní osob|doporučení|doporučil|manžel|nadřízen|zákonný zástupce',
  ].join('|')})`,
  'u',
);

const FULL_NAMES = [...namesOf('full-name'), WHOLE('full name|legal name|first and last name')];

/** A name only a person has, in one word. */
const A_PERSONS_NAME = word([
  '(?:vor|nach|familien|zu|ruf|geburts)namen?|prénoms?|apellidos?|(?:voor|achter)na(?:am|men)',
  'familienaam|roepnaam|sobrenomes?|cognom[ei]|(?:för|efter)namn|(?:for|etter|efter)navn',
  'etunim(?:i|et)|sukunimi|imię|imiona|nazwisko|příjmení|surname|forename',
]);
/** What a label for one has besides. */
const BESIDE_A_NAME = word([
  ...WHOSE,
  'names?|noms?|nombres?|nome|naam|namn|navn|nimi|jméno|und|et|y|e|ed|en|och|og|ja|i|a|n|s',
  'il|el|l[ea]?|o|vor|voor|för|for|etu|first|last|legal|preferred|given|family',
  WHETHER,
]);

/** Whether labels ask for a person's name, in words a company's or a school's name isn't. */
const askWho = (labels: readonly string[]) => {
  const among = (names: readonly RegExp[]) =>
    labels.some((label) => names.some((name) => name.test(label)));
  return (
    among([...FIRST_NAMES, ...LAST_NAMES, ...FULL_NAMES, APELIDO]) ||
    labels.some((label) => madeOf(wordsOf(label), A_PERSONS_NAME, BESIDE_A_NAME)) ||
    HALVES.some(([first, last]) => among([first]) && among([last]))
  );
};

/**
 * Whether a group shows it's about the person applying, by what it asks: it has no name of its own,
 * or it asks for a name that only a person has, or an email. "Ort" in a group fillfree can't tell
 * may be an employer's or a school's town, and is left rather than guessed.
 */
export const isAboutThem = (group: string, labels: readonly string[]): boolean =>
  group === '' || askWho(labels) || labels.some(asksEmail);

const NUMBER = /^\p{N}+$/u;
const IN_A_STEP = word(['\\p{N}+|details?|info|information|optional']);

/**
 * Whether a group's name is a form's step in English, "Stage 2" being an internship in French:
 * "surely" with how many there are, though "of" is "or" in Dutch, and "maybe" without.
 */
function namesAStep(group: string): 'surely' | 'maybe' | undefined {
  const [stage, which = '', ...rest] = wordsOf(group);
  if (stage !== 'stage' || !NUMBER.test(which)) return undefined;
  if (rest[0] === 'of' && NUMBER.test(rest[1] ?? '')) return 'surely';
  return rest.every((each) => IN_A_STEP.test(each)) ? 'maybe' : undefined;
}

/**
 * Whether a group is about a job or a school of theirs, by its name and its labels. One that asks
 * for a first or a last name is about a person, whatever it's called, and so is what may be a
 * form's step where it asks for an email.
 */
export function isEntryElsewhere(group: string, labels: readonly string[]): boolean {
  if (!namesAnEntry(group) || askWho(labels)) return false;
  const step = namesAStep(group);
  return step === undefined || (step === 'maybe' && !isAboutThem(group, labels));
}
