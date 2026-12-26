import { LETTER } from '../questions/wording';
import type { ProfileTopic } from './classify';

/*
 * How forms in other languages ask for what's in a profile's contact details, in the languages a
 * job board has its own forms in: those fillfree writes in, with Finnish, Polish and Czech. Each is
 * a whole label ("Vorname"), never words within a longer one: an employer's own question can name a
 * town or a phone and ask something else about it. A country isn't here, as the profile's is in
 * English, nor a street address, which the profile hasn't.
 */

type Wordings = Partial<Record<ProfileTopic, string>>;

const GERMAN: Wordings = {
  'first-name': 'vornamen?|vorname\\(n\\)',
  'last-name': 'nachname|familienname|zuname',
  'full-name': 'vor- (und|&) (nach|zu|familien)name|vorname,? (und )?nachname|vollständiger name',
  email: 'e-?mail-?adresse|mail-?adresse',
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
  email: 'courriel|adresse (électronique|courriel|mail)',
  phone: '(numéro de |n° de )?téléphone( portable| mobile)?|numéro de portable',
  city: 'ville( de résidence)?',
  location: 'lieu( de résidence)?|localisation( actuelle)?',
  'postal-code': 'code postal',
};

const SPANISH: Wordings = {
  'first-name': 'nombres|nombre\\(s\\)|nombre de pila',
  'last-name': 'apellidos?|apellido\\(s\\)',
  'full-name': 'nombre completo|nombres? y apellidos?',
  email: 'correo|(dirección de )?correo electrónico',
  phone: '(número de )?tel[ée]fono( móvil| celular| de contacto)?|(número de )?(móvil|celular)',
  city: 'ciudad( de residencia)?|localidad',
  location: 'ubicación( actual)?|lugar de residencia',
  'postal-code': 'código postal',
};

const DUTCH: Wordings = {
  'first-name': 'voornaam|voornamen',
  'last-name': 'achternaam|familienaam',
  'full-name': 'volledige naam|voor- en achternaam|voornaam en achternaam',
  email: 'e-?mailadres',
  phone: 'telefoon|(mobiel )?telefoonnummer|mobiel|mobiele? nummer|gsm(-?nummer)?',
  city: 'woonplaats|plaats|stad',
  location: 'locatie|huidige (locatie|woonplaats)',
};

const PORTUGUESE: Wordings = {
  'first-name': 'primeiro nome|nome próprio',
  'last-name': 'sobrenome|último nome',
  'full-name': 'nome completo|nome e (sobrenome|apelido)',
  email: '(endereço de )?correio (eletrónico|eletrônico)',
  phone: '(número de )?(telefone|celular|telemóvel)( celular| de contato| de contacto)?',
  city: 'cidade( de residência)?|localidade',
  location: 'localização( atual)?',
  'postal-code': 'cep',
};

const ITALIAN: Wordings = {
  'last-name': 'cognome',
  'full-name': 'nome (e|ed|&) cognome|cognome e nome|nome completo',
  email: 'indirizzo di posta elettronica',
  phone: '(numero di )?(telefono|cellulare)|recapito telefonico',
  city: 'città( di residenza)?|comune di residenza',
  location: 'luogo( di residenza)?',
  'postal-code': 'cap|codice postale',
};

const SWEDISH: Wordings = {
  'first-name': 'förnamn',
  'last-name': 'efternamn',
  'full-name': 'fullständigt namn|för- och efternamn',
  email: 'e-?post|e-?postadress|e-?mailadress|mejl|mejladress',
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
  email: 'e-?post|e-?(post|mail)adresse',
  phone: 'mobiltelefon|(telefon|mobil)nummer|tlf\\.?',
  city: 'bosted|poststed',
  location: 'sted|bopæl',
  'postal-code': 'postnr\\.?',
};

const FINNISH: Wordings = {
  'first-name': 'etunimi|etunimet',
  'last-name': 'sukunimi',
  'full-name': 'nimi|koko nimi|etu- ja sukunimi',
  email: 'sähköposti|sähköpostiosoite',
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
/** That it needn't or must be answered, said in brackets after it. */
const WHETHER = ` \\((?:optional|facultatif|facultative|opcional|optioneel|opzionale|facoltativo|valfritt?|frivilligt?|valgfritt?|valinnainen|opcjonaln[ey]|volitelné|nepovinné|erforderlich|pflichtfeld|obligatoire|obligatorio|obligatório|vereist|verplicht|obbligatorio|obligatoriskt?|påkrævet|pakollinen|wymagane|povinné)\\)`;

const WHOLE = (names: string) => new RegExp(`^${YOUR}(?:${names})(?:${WHETHER})?$`, 'u');

const TOPICS = [
  'full-name',
  'first-name',
  'last-name',
  'email',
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

/**
 * The two boxes a name is asked in, where one says too little by itself: "First" and "Last", as
 * Personio has them, or "Nombre" beside "Apellidos". Each is only read so beside the other.
 */
const HALVES: readonly (readonly [first: RegExp, last: RegExp])[] = (
  [
    ['first', 'last'],
    ['name', 'surname'],
    ['vorname', 'name'],
    ['prénoms?|prénom\\(s\\)', 'nom|noms'],
    ['nombre', 'apellidos?|apellido\\(s\\)|primer apellido'],
    ['voor', 'achter'],
    ['voornaam', 'naam'],
    ['primeiro', 'último'],
    // Portugal's surname, which is a nickname in Brazil.
    ['nome|nome próprio|primeiro nome', 'cognome|sobrenome|apelido'],
    ['första', 'sista'],
    ['første', 'sidst|sidste|siste'],
    ['jméno', 'příjmení'],
    ['první', 'poslední'],
  ] as const
).map(([first, last]) => [WHOLE(first), WHOLE(last)]);

/** A name asked for in one word, which is all of it where no box beside it asks for the rest. */
const NAME = WHOLE('nom|nombre|nome|naam|namn|navn|jméno');

/**
 * Which part of a name a label asks for, by the form's labels, or the whole of it. All are lower
 * case, less any mark after them.
 */
export function nameAsked(
  asked: string,
  labels: readonly string[],
): 'first-name' | 'last-name' | 'full-name' | undefined {
  for (const [first, last] of HALVES) {
    if (first.test(asked) && labels.some((label) => last.test(label))) return 'first-name';
    if (last.test(asked) && labels.some((label) => first.test(label))) return 'last-name';
  }
  return NAME.test(asked) ? 'full-name' : undefined;
}

/**
 * Someone other than the person applying, as `SOMEONE_ELSE` has it in English: whoever to call in
 * an emergency, a reference, a contact, whoever referred them.
 */
export const SOMEONE_ELSEWHERE = new RegExp(
  `(?<!${LETTER})(?:${[
    'notfall|ansprechpartner|kontaktperson|referenz(?!nummer)|angehörige|empfohlen von|empfehlung',
    'urgence|personne à (contacter|prévenir)|référent(?!iel)|recommandé',
    'emergencia|persona de contacto|referencia|familiar|recomendad',
    'noodgeval|noodcontact|contactpersoon|referentie|aanbevolen door',
    'emergência|pessoa de contato|referência|indicado por|indicação',
    'emergenza|persona di riferimento|referenze|segnalato da',
    'nödfall|nödkontakt|anhörig|referens|rekommenderad av',
    'nødstilfelle|nødkontakt|pårørende|referanse|anbefalt af',
    'hätätapau|lähiomai|suosittelij|yhteyshenkilö',
    'nagłym wypadku|osoba kontaktowa|referencj|polecając',
    'nouzov|kontaktní osob|doporučen',
  ].join('|')})`,
  'u',
);
