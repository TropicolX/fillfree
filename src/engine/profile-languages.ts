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
  'first-name': 'nombres|nombre\\(s\\)|nombre de pila|primer nombre',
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
  'full-name': 'koko nimi|etu- ja sukunimi',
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

/**
 * A group that asks about one of their jobs or schools, or about an employer, as "Work
 * Experience 1" does in English (`entries.ts`): a town in it is that job's, not the person's.
 */
const NOT_THEIRS = `(?:${[
  '(?:berufs|arbeits)(?:erfahrung(?:en)?|stationen)|berufspraxis|erfahrung(?:en)?|werdegang',
  'beschäftigung(?:en)?|anstellung(?:en)?|arbeitsverhältnis(?:se)?|tätigkeit(?:en)?|praktik(?:um|a)',
  'stellen?|ausbildung(?:en)?|(?:schul)?bildung|bildungsweg|studium|(?:hoch)?schulen?',
  'abschl(?:uss|üsse)|arbeitgeber|employeurs?|empleador(?:es)?|werkgevers?|empregador(?:es)?',
  'dator[ei] di lavoro|arbetsgivare|arbeidsgivere?|arbejdsgivere?|työnantajat?',
  'pracodaw(?:ca|cy)|zaměstnavatelé?',
  'expériences?(?: professionnelles?)?|parcours(?: professionnel| scolaire)?|emplois?|postes?',
  'stages?|formations?|études|diplômes?|scolarité|écoles?',
  'experiencias?(?: (?:laboral|profesional)(?:es)?)?|(?:historial|vida) laboral|empleos?|puestos?',
  'trabajos?|prácticas|educación|estudios|formaci(?:ón|ones)|escuelas?',
  '(?:werk)?ervaring(?:en)?|dienstverband(?:en)?|baan|banen|functies?|opleiding(?:en)?|onderwijs',
  'studies?|experiências?(?: profissiona(?:l|is))?|empregos?|trabalhos?|cargos?|estágios?',
  'educação|escolaridade|formaç(?:ão|ões)|escolas?',
  'esperienz[ae](?: (?:lavorativ|professional)[aei])?|impieg(?:o|hi)|lavor[oi]|tirocinio?',
  'istruzione|formazion[ei]|studi|scuol[ae]',
  '(?:arbetslivs|arbets|yrkes)?erfarenhet(?:er)?|anställning(?:ar)?|jobb|praktik',
  'utbildning(?:ar)?|studier|skol(?:a|or|er?)',
  '(?:arbeids|arbejds|erhvervs|yrkes)?erfaring(?:er)?|ansettelser?|ansættelser?|stilling(?:er)?',
  'praksis|utdann(?:elser?|ing(?:er)?)|uddannelser?',
  'työkokemu(?:s|ksesi)|työpaik(?:ka|at)|työsuh(?:de|teet)|harjoittelu|koulutu(?:s|kset|ksesi)',
  'opin(?:not|tosi)|koulut?',
  'doświadczeni[ea](?: zawodowe)?|zatrudnieni[ea]|prac[ae]|stanowisk[oa]|staże?|wykształcenie',
  'edukacja|szkoł[ay]|studia',
  '(?:pracovní )?(?:zkušenosti?|praxe)|zaměstnání|práce|pozice|stáže?|vzdělání|škol[ay]',
].join('|')})`;
const AND = ' ?(?:[&/+,]|und|et|y|e|en|och|og|ja|i|a) ';
/** Whose they are: theirs, as the form says "your" or, in their own voice, "my". */
const WHOSE = `(?:${[
  '(?:dein|ihr|mein|eur)e?|vos|votre|tes|ton|ta|mes|mon|ma|tus?|sus?|mis?|vuestr[oa]s?',
  'jouw|uw|je|mijn|(?:[oa]s? )?(?:teu|tua|seu|sua|meu|minha)s?',
  '(?:(?:il|la|i|le) )?(?:tuo|tua|tuoi|tue|suo|sua|suoi|sue|mio|mia|miei|mie|vostr[oaie])',
  'din|ditt|dit|dina|dine|min|mitt|mit|mina|mine|er|ert|era|deres|jeres|omat?',
  '(?:twoj|moj|swoj)[ea]|twój|mój|vaše|váš|tvoje|tvůj|můj',
].join('|')})`;
/** Which of them: the last, the one they're in, the one before, the highest, or what kind. */
const WHICH = `(?:${[
  '(?:weiter|letzt|aktuell|jetzig|derzeitig|vorherig|früher|bisherig|höchst|ander|sonstig)e[rs]?',
  '(?:beruflich|praktisch|relevant|schulisch|akademisch)e[rs]?',
  'derniers?|dernières?|actuel(?:le)?s?|précédente?s?|antérieure?s?|autres?',
  'académiques?|universitaires?|initiale|acad[éê]mic[oa]s?',
  'universitári[oa]s?|universitari(?:[oae]s?)?',
  'últim[oa]s?|actual(?:es)?|atua(?:l|is)|anterior(?:es)?|ou?tr[oa]s?',
  'ultim[oaie]|attual[ei]|precedent[ei]|altr[oaie]',
  'laatste|huidige|vorige|eerdere|andere|overige|hoogste',
  'senaste|nuvarande|tidigare|högsta|annan|annat|andra|övriga?',
  'siste|nåværende|tidligere|høyeste|seneste|nuværende|højeste|annen|annet|anden|andet|andre',
  'viimeisin|nykyinen|edellinen|aiempi|aiemmat|muut?|korkein',
  'ostatni[ea]?|obecn[aey]|poprzedni[ea]?|inn[aey]|kolejn[aey]|najwyższe',
  'poslední|současn[áéý]|předchozí|další|jin[áéý]|nejvyšší',
].join('|')})`;
/** One of them by itself or two together, with "your", a number, or which one it is. */
const ENTRY = new RegExp(
  [
    `^(?:\\d+\\. ?)?(?:${WHOSE} )?(?:${WHICH} ){0,2}`,
    `${NOT_THEIRS}(?:${AND}${NOT_THEIRS})?(?: ${WHICH})?(?: ?[#(]?\\d+\\)?)?$`,
  ].join(''),
  'u',
);

const FULL_NAMES = [...namesOf('full-name'), WHOLE('full name|legal name|first and last name')];

/**
 * Whether a group is about a job or a school of theirs, by its name and its labels. One that asks
 * for a first or a last name is about a person, whatever it's called: "Stage 1" is an internship
 * in French, and the first step of a form in English.
 */
export function isEntryElsewhere(group: string, labels: readonly string[]): boolean {
  const names = [...FIRST_NAMES, ...LAST_NAMES, ...FULL_NAMES];
  return ENTRY.test(group) && !labels.some((label) => names.some((name) => name.test(label)));
}
