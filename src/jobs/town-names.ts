import { plain } from '../engine/fit';

/*
 * The towns that go by more than one name in the places employers write, as Cologne is "Köln" on
 * most of its jobs (SPEC 4.3): someone looking there means all of them. They're the ones with jobs
 * under two names on the board, or under a name people don't type. A name that's as much another
 * town's is left out: "Madras" is one in Oregon.
 */

/** Each town's names, in plain letters. */
export const TOWNS = [
  // North America.
  'new york|new york city|nyc',
  'san francisco|sf',
  'washington dc|washington d c|washington district of columbia',
  'philadelphia|philly',
  'oklahoma city|okc',
  'st louis|saint louis',
  'st paul|saint paul',
  'mexico city|ciudad de mexico|cdmx|mexico df|mexico d f',
  // Germany, Austria and Switzerland.
  'munich|munchen|muenchen',
  'cologne|koln|koeln',
  'nuremberg|nurnberg|nuernberg',
  'dusseldorf|duesseldorf',
  'frankfurt|frankfurt am main',
  'hanover|hannover',
  'freiburg|freiburg im breisgau',
  'vienna|wien',
  'zurich|zuerich',
  'geneva|geneve|genf',
  'lucerne|luzern',
  'bern|berne',
  'basel|basle',
  // The rest of Europe.
  'brussels|bruxelles|brussel',
  'antwerp|antwerpen|anvers',
  'ghent|gent|gand',
  'bruges|brugge',
  'ostend|oostende',
  'liege|luik',
  'the hague|hague|den haag|s gravenhage',
  'den bosch|s hertogenbosch',
  'copenhagen|kobenhavn|kopenhagen',
  'aarhus|arhus',
  'gothenburg|goteborg',
  'helsinki|helsingfors',
  'warsaw|warszawa',
  'krakow|cracow|krakau',
  'prague|praha|prag',
  'pilsen|plzen',
  'bucharest|bucuresti|bukarest',
  'belgrade|beograd',
  'kyiv|kiev',
  'tirana|tirane',
  'pristina|prishtina',
  'athens|athina',
  'heraklion|iraklion',
  'limassol|lemesos',
  'milan|milano',
  'rome|roma',
  'turin|torino',
  'florence|firenze',
  'naples|napoli',
  'venice|venezia',
  'genoa|genova',
  'padua|padova',
  'bolzano|bozen',
  'lisbon|lisboa',
  'porto|oporto',
  'seville|sevilla',
  'zaragoza|saragossa',
  'san sebastian|donostia',
  'dunkirk|dunkerque',
  // Asia and Africa.
  'bengaluru|bangalore|blr',
  'gurugram|gurgaon',
  'delhi|new delhi',
  'mumbai|bombay',
  'kolkata|calcutta',
  'kochi|cochin',
  'thiruvananthapuram|trivandrum',
  'vadodara|baroda',
  'mysuru|mysore',
  'mangaluru|mangalore',
  'kozhikode|calicut',
  'puducherry|pondicherry',
  'visakhapatnam|vizag',
  'ahmedabad|ahmadabad',
  'ho chi minh|saigon|sai gon|hcmc',
  'hanoi|ha noi',
  'haiphong|hai phong',
  'malacca|melaka',
  'beijing|peking',
  'tel aviv|tel aviv yafo|tel aviv jaffa',
  'raanana|ra anana',
  'petah tikva|petach tikva|petah tiqva',
  'riyadh|ar riyad',
  'mecca|makkah',
  'cairo|al qahirah',
  'giza|al jizah',
  'gqeberha|port elizabeth',
];

/**
 * Short names that are the town's only where nothing else is typed, and that say another place in an
 * employer's words: "New Orleans, LA", "Kochi, KL", "Bogotá, D.C.".
 */
const ALONE: Readonly<Record<string, string>> = {
  la: 'los angeles',
  kl: 'kuala lumpur',
  dc: 'dc|washington dc|washington d c|washington district of columbia',
};

/** A town's names, each as its words: a place with any one of them is there. */
export type TownNames = readonly (readonly string[])[];

const namesOf = (names: string): TownNames => names.split('|').map((name) => name.split(' '));

const BY_NAME: ReadonlyMap<string, TownNames> = new Map(
  TOWNS.flatMap((names) => names.split('|').map((name) => [name, namesOf(names)] as const)),
);

/** The most words one is written in: "Washington, District of Columbia". */
export const LONGEST_TOWN = 4;

/** The names of the town that words are the whole name of, where it has more than one. */
export const townNamed = (words: string): TownNames | undefined => BY_NAME.get(plain(words));

/** The same for short names, which are a town's by themselves alone. */
export const townAlone = (words: string): TownNames | undefined => {
  const names = ALONE[words];
  return names === undefined ? undefined : namesOf(names);
};

/** A word of a name, and the ways it's shortened or written out: "Fort Collins", "Ft. Collins". */
const SAME_WORD: Readonly<Record<string, readonly string[]>> = {
  saint: ['st'],
  st: ['saint', 'sankt'],
  sankt: ['st'],
  fort: ['ft'],
  ft: ['fort'],
  mount: ['mt'],
  mt: ['mount'],
};
export const sameWords = (word: string): readonly string[] => SAME_WORD[word] ?? [];
