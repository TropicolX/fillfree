import { plain } from '../../src/engine/fit';

/*
 * Whether an employer is on a government's register of those licensed to sponsor a visa, by its
 * name. A register has its legal name ("Northwind Freight UK Ltd") where its board has the one it
 * goes by ("Northwind Freight"), so what follows a name is left out of both. It's a match of names
 * and no more: whoever is shown one is shown the register's name with it.
 */

/** What kind of company it is. As `plain` has them, so "B.V." is "b v". */
const KINDS = new Set(
  (
    'limited,ltd,plc,llp,lp,cic,inc,incorporated,llc,corp,corporation,gmbh,ag,se,ab,as,oy,sa,sas,' +
    'sarl,srl,spa,pty,bv,nv,b v,n v,s a'
  ).split(','),
);

/** Where it is, or what part of the whole. */
const PARTS = new Set(
  (
    'uk,u k,gb,g b,united kingdom,great britain,britain,england,london,ireland,europe,eu,emea,' +
    'netherlands,nederland,nl,benelux,amsterdam,international,global,worldwide,group,holding,' +
    'holdings'
  ).split(','),
);

/** What it does, in words many have: "Wayfarer Technologies" for one that goes by "Wayfarer". */
const TRADES = new Set(
  (
    'ai,technologies,technology,tech,labs,lab,software,systems,services,solutions,digital,data,' +
    'networks,network,operations,payments,research,studios,studio,games,bank,engineering,trading,' +
    'science'
  ).split(','),
);

/** A name without the words that end it, for as long as they're any of these. */
function without(name: string, ...endings: ReadonlySet<string>[]): string {
  const ends = (words: string) => endings.some((some) => some.has(words));
  // "Harvey & London" is two names, not Harvey's in London.
  let words = plain(name.replaceAll('&', ' and ')).split(' ');
  while (words.length > 1) {
    if (words.length > 2 && ends(words.slice(-2).join(' '))) words = words.slice(0, -2);
    else if (ends(words.at(-1) ?? '')) words = words.slice(0, -1);
    else break;
  }
  return words.join(' ');
}

/** The names one entry has: "Coastal Crossings Ltd t/a Tidewater" is on it by both. */
const namesOf = (entry: string) => entry.split(/\b(?:t\/a|t\.a\.|trading as) /i);

/** One entry on a register, by one of its names: with what it does, and not where it is. */
interface Listed {
  entry: string;
  name: string;
}

/** The shortest of some entries, as the one that adds the least to the name it was found by. */
const plainest = (listed: readonly Listed[]) =>
  listed.reduce((one, other) => (other.entry.length < one.entry.length ? other : one)).entry;

/** Whether it's one company: on the register once, or by one name, written more than one way. */
const isOne = (listed: readonly Listed[]) =>
  [listed.map(({ entry }) => entry), listed.map(({ name }) => name)].some(
    (all) => new Set(all).size === 1,
  );

/**
 * Finds employers on a register, by the names they go by, and says each one's own entry there. A
 * name that's the same but for the kind of company comes before one that also says where it is. One
 * that adds what it does counts only where no other company does, as "Lantern Labs" and "Lantern
 * Payments" are two.
 */
export function licensedAmong(register: readonly string[]): (name: string) => string | undefined {
  const steps = [[KINDS], [KINDS, PARTS], [KINDS, PARTS, TRADES]].map((endings) => {
    const entries = new Map<string, Listed[]>();
    for (const entry of register) {
      for (const one of namesOf(entry)) {
        const short = without(one, ...endings);
        const listed = { entry, name: without(one, KINDS, PARTS) };
        if (short !== '') entries.set(short, [...(entries.get(short) ?? []), listed]);
      }
    }
    return entries;
  });
  const [same, elsewhere, larger] = steps;
  return (name) => {
    const short = without(name, KINDS, PARTS);
    const found = same?.get(without(name, KINDS)) ?? elsewhere?.get(short);
    if (found !== undefined) return plainest(found);
    const near = larger?.get(short) ?? [];
    return isOne(near) ? plainest(near) : undefined;
  };
}
