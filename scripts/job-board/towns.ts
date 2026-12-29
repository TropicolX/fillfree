import { plain } from '../../src/engine/fit';

/*
 * The towns boards post software jobs at without saying the country ("Paris", "Bengaluru"), each
 * with its country's code, in plain letters and in each spelling they're posted in. The ones read
 * most often on real boards, not a gazetteer: a town that isn't here leaves a job's country unsaid.
 * One name in two countries is the one posted more ("Dublin" is Ireland's), and a name as common
 * in both ("Cambridge", "Durham") is left out.
 */
export const BY_COUNTRY: Readonly<Record<string, string>> = {
  AE: 'dubai|abu dhabi',
  AR: 'buenos aires|cordoba argentina',
  AT: 'vienna|wien|graz|linz|salzburg|innsbruck',
  AU: 'sydney|melbourne|brisbane|perth|adelaide|canberra|gold coast|hobart',
  BE: 'brussels|bruxelles|brussel|antwerp|antwerpen|ghent|gent|leuven',
  BG: 'sofia|plovdiv|varna',
  BR: 'sao paulo|rio de janeiro|belo horizonte|florianopolis|curitiba|porto alegre|recife|campinas|brasilia',
  BY: 'minsk',
  CA: 'toronto|vancouver|north vancouver|montreal|ottawa|calgary|edmonton|quebec city|winnipeg|mississauga|markham|kitchener|burnaby',
  CH: 'zurich|geneva|geneve|lausanne|basel|bern|zug|lugano',
  CL: 'santiago|santiago de chile',
  CN: 'beijing|shanghai|shenzhen|guangzhou|hangzhou|chengdu',
  CO: 'bogota|medellin',
  CY: 'limassol|nicosia',
  CZ: 'prague|praha|brno|ostrava',
  DE: 'berlin|munich|munchen|hamburg|cologne|koln|frankfurt|frankfurt am main|stuttgart|dusseldorf|leipzig|dresden|nuremberg|nurnberg|karlsruhe|hannover|hanover|bremen|bonn|heidelberg|mannheim|aachen|augsburg|darmstadt|dortmund|essen|walldorf|ulm|regensburg|potsdam|freiburg|jena|munster|paderborn|kiel|kassel|bielefeld|wurzburg|wolfsburg|ingolstadt|erlangen',
  DK: 'copenhagen|kobenhavn|aarhus|arhus|odense|aalborg',
  EE: 'tallinn|tartu',
  EG: 'cairo',
  ES: 'madrid|barcelona|valencia|malaga|seville|sevilla|bilbao|zaragoza|alicante',
  FI: 'helsinki|espoo|tampere|oulu|turku|vantaa',
  FR: 'paris|lyon|toulouse|nantes|bordeaux|lille|marseille|montpellier|rennes|strasbourg|grenoble|sophia antipolis|nice|aix en provence|la defense|levallois perret',
  GB: 'london|manchester|edinburgh|glasgow|bristol|birmingham|leeds|belfast|cardiff|liverpool|sheffield|nottingham|newcastle|newcastle upon tyne|oxford|reading|brighton|southampton|milton keynes|leicester|aberdeen|dundee|exeter|cheltenham|gloucester|guildford|bournemouth|maidenhead|slough|swindon|swansea|coventry|leamington spa',
  GE: 'tbilisi|batumi',
  GR: 'athens|thessaloniki',
  HR: 'zagreb|osijek',
  HU: 'budapest|debrecen|szeged',
  ID: 'jakarta|bandung',
  IE: 'dublin|cork|galway|limerick',
  IL: 'tel aviv|tel aviv yafo|tel aviv jaffa|haifa|jerusalem|herzliya|petah tikva|ramat gan|raanana|netanya',
  IN: 'bangalore|bengaluru|hyderabad|pune|mumbai|chennai|gurgaon|gurugram|noida|new delhi|delhi|delhi ncr|kolkata|ahmedabad|kochi|coimbatore|trivandrum|thiruvananthapuram|jaipur|indore|navi mumbai',
  IS: 'reykjavik',
  IT: 'milan|milano|rome|roma|turin|torino|bologna|florence|firenze|naples|napoli|padova|genova',
  JP: 'tokyo|osaka|kyoto|fukuoka',
  KE: 'nairobi',
  KR: 'seoul|pangyo|busan',
  LK: 'colombo',
  LT: 'vilnius|kaunas',
  LU: 'luxembourg city',
  LV: 'riga',
  MA: 'casablanca|rabat',
  MX: 'mexico city|ciudad de mexico|cdmx|guadalajara|monterrey',
  MY: 'kuala lumpur|petaling jaya|penang|cyberjaya',
  NG: 'lagos|abuja',
  NL: 'amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|groningen|nijmegen|den bosch|arnhem|haarlem|leiden|hilversum|amersfoort|maastricht|enschede|tilburg|breda|veldhoven',
  NO: 'oslo|bergen|trondheim|stavanger',
  NZ: 'auckland|wellington|christchurch|hamilton new zealand|dunedin',
  PE: 'lima',
  PH: 'manila|metro manila|makati|cebu|cebu city|taguig|quezon city',
  PK: 'karachi|lahore|islamabad',
  PL: 'warsaw|warszawa|krakow|cracow|wroclaw|gdansk|poznan|lodz|katowice|gdynia|szczecin|lublin|bydgoszcz|rzeszow|gliwice|zabrze',
  PT: 'lisbon|lisboa|porto|braga|coimbra|aveiro',
  QA: 'doha',
  RO: 'bucharest|bucuresti|cluj|cluj napoca|iasi|timisoara|brasov',
  RS: 'belgrade|beograd|novi sad|nis',
  SA: 'riyadh|jeddah',
  SE: 'stockholm|gothenburg|goteborg|malmo|uppsala|linkoping|lund|umea|vasteras',
  SI: 'ljubljana|maribor',
  SK: 'bratislava|kosice',
  TH: 'bangkok',
  TR: 'istanbul|ankara|izmir',
  TW: 'taipei|taipei city|new taipei city|hsinchu|taichung',
  UA: 'kyiv|kiev|lviv|kharkiv|odesa|dnipro',
  US: 'san francisco|sf|bay area|sf bay area|san francisco bay area|silicon valley|new york|new york city|nyc|manhattan|brooklyn|jersey city|los angeles|la|seattle|bellevue|redmond|kirkland|boston|austin|chicago|denver|boulder|atlanta|dallas|houston|san antonio|miami|boca raton|tampa|orlando|philadelphia|pittsburgh|washington|washington dc|washington d c|portland|san diego|san jose|san mateo|palo alto|mountain view|sunnyvale|menlo park|redwood city|south san francisco|santa clara|cupertino|oakland|berkeley|burlingame|foster city|santa monica|culver city|irvine|costa mesa|torrance|el segundo|las vegas|phoenix|scottsdale|salt lake city|lehi|raleigh|charlotte|nashville|minneapolis|detroit|columbus|indianapolis|kansas city|st louis|baltimore|huntsville|arlington|reston|mclean|ann arbor|milwaukee',
  UY: 'montevideo',
  VN: 'hanoi|ha noi|ho chi minh|ho chi minh city|da nang|saigon',
  ZA: 'cape town|johannesburg|pretoria|durban|stellenbosch',
};

const COUNTRY_OF = new Map(
  Object.entries(BY_COUNTRY).flatMap(([country, towns]) =>
    towns.split('|').map((town) => [town, country] as const),
  ),
);

/** The country of a town, by its name alone and in full. */
export const countryOfTown = (town: string): string | undefined => COUNTRY_OF.get(plain(town));

/** Every town of four letters or more, the longest first: "SF" and "LA" are only read alone. */
const IN_WORDS = new RegExp(
  `\\b(${[...COUNTRY_OF.keys()]
    .filter((town) => town.length > 3)
    .sort((one, other) => other.length - one.length)
    .join('|')})\\b`,
  'g',
);

/** The countries of the towns named among other words: "9th arrondissement of Paris". */
export const countriesOfTownsIn = (words: string): string[] =>
  [...plain(words).matchAll(IN_WORDS)].flatMap(([town]) => COUNTRY_OF.get(town) ?? []);
