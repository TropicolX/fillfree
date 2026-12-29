/*
 * The towns that employers write with no state beside them, by the state each is in: someone looking
 * in Washington means the jobs in "Seattle" too (SPEC 4.3). They're the ones with a dozen jobs or
 * more so on the board. One that's in another state for more than one job in twenty is left out, as
 * Portland is. Two that are written as one, such as "Raleigh-Durham", are there by that name too.
 */

/** In plain letters, by country and state. */
export const TOWNS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  US: {
    AL: 'huntsville|mobile',
    AR: 'little rock|bentonville',
    AZ: 'phoenix|mesa|scottsdale|tempe',
    CA:
      'san francisco|sf|san francisco bay area|san francisco bay|sf bay area|sf bay|bay area|' +
      'south san francisco|san jose|palo alto|mountain view|san mateo|santa clara|' +
      'redwood city|menlo park|oakland|san carlos|alameda|hayward|emeryville|milpitas|' +
      'cupertino|foster city|los angeles|el segundo|torrance|santa monica|century city|' +
      'culver city|long beach|gardena|seal beach|irvine|san diego|oxnard|ventura|goleta|' +
      'san bernardino|sacramento|rancho cordova|stockton|bakersfield|truckee',
    CO: 'denver|boulder|colorado springs',
    CT: 'meriden',
    FL:
      'miami|tampa|orlando|boca raton|west palm beach|fort lauderdale|ft lauderdale|delray beach|' +
      'pinecrest',
    GA: 'atlanta|calhoun|savannah|alpharetta',
    HI: 'honolulu',
    IA: 'des moines',
    ID: 'boise',
    IL: 'chicago|moline',
    IN: 'indianapolis|south bend',
    KS: 'olathe|overland park|topeka|wichita',
    LA: 'new orleans|baton rouge|lake charles',
    MA: 'boston|framingham|woburn|hopkinton|waltham',
    MD: 'baltimore|bethesda|annapolis junction|frederick',
    MI: 'detroit|ann arbor|grand rapids',
    MN: 'minneapolis|minneapolis st paul|minneapolis saint paul|cloquet|shakopee',
    MO: 'st louis|saint louis',
    NC:
      'charlotte|raleigh|durham|raleigh durham|raleigh durham chapel hill|' +
      'research triangle park|apex|huntersville|winston salem',
    NE: 'omaha',
    NJ: 'jersey city',
    NM: 'albuquerque',
    NV: 'las vegas|reno',
    NY: 'new york|new york city|nyc|manhattan|brooklyn|queens|bronx|staten island|melville',
    OH: 'cincinnati',
    OK: 'oklahoma city',
    PA: 'philadelphia|pittsburgh',
    SC: 'sumter|fort mill',
    TN: 'nashville|memphis|knoxville|chattanooga',
    TX:
      'austin|dallas|dfw|dallas fort worth|dallas ft worth|fort worth|houston|the woodlands|' +
      'sugar land|san antonio|el paso|frisco|mckinney|plano|lewisville|amarillo|bastrop|' +
      'hutto|lockhart|san juan|texas city',
    UT: 'salt lake city|draper',
    VA: 'herndon|chantilly|mclean|reston|falls church|virginia beach',
    WA: 'seattle|spokane|spokane valley|mercer island|woodinville',
    WI: 'milwaukee|fond du lac|sheboygan',
  },
  CA: {
    AB: 'calgary|edmonton|fort mcmurray',
    BC:
      'vancouver|burnaby|victoria|richmond|surrey|abbotsford|kamloops|nanaimo|prince george|' +
      'dease lake',
    MB: 'winnipeg',
    NB: 'moncton|fredericton',
    NS:
      'halifax|dartmouth|sydney|north sydney|truro|yarmouth|kentville|bedford|antigonish|digby|' +
      'new glasgow|liverpool|lower sackville|port hawkesbury|eskasoni|canso|berwick',
    ON:
      'toronto|ottawa|mississauga|brampton|markham|oakville|hamilton|kitchener|waterloo|' +
      'kitchener waterloo|windsor|london|peterborough',
    QC:
      'montreal|quebec city|laval|longueuil|brossard|boucherville|boisbriand|pointe claire|dorval|' +
      'saint laurent|gatineau|sherbrooke|saguenay|levis|trois rivieres|drummondville|granby|' +
      'victoriaville|rimouski|saint eustache|val d or|rouyn noranda|sept iles|chibougamau',
  },
  AU: {
    ACT: 'canberra',
    NSW: 'sydney|north sydney|cooma',
    QLD: 'brisbane|gold coast',
    SA: 'adelaide',
    TAS: 'hobart',
    VIC: 'melbourne|bendigo',
    WA: 'perth',
  },
};

/**
 * Those that are better known in another country, by that one's code: they have more jobs there than
 * in the state they're under.
 */
const BETTER_KNOWN: Readonly<Record<string, readonly string[]>> = {
  AU: ['sydney', 'north sydney'],
  GB: ['london', 'liverpool', 'peterborough'],
  PR: ['san juan'],
  US: ['richmond', 'bedford', 'berwick'],
};
/** Whether a town is one of those in a country. */
export const isAlsoIn = (country: string, town: string): boolean =>
  BETTER_KNOWN[country]?.includes(town) === true;

/** The state a town is in, by its country and its name in plain letters. */
const HOMES: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(
  Object.entries(TOWNS).map(([country, states]) => [
    country,
    new Map(
      Object.entries(states).flatMap(([code, towns]) =>
        towns.split('|').map((town) => [town, code] as const),
      ),
    ),
  ]),
);
export const homeOf = (country: string, town: string): string | undefined =>
  HOMES.get(country)?.get(town);

/** The towns of a state, by its country and its code. */
export const townsOf = (country: string, code: string): readonly string[] =>
  TOWNS[country]?.[code]?.split('|') ?? [];
