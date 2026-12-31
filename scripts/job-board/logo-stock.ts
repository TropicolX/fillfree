import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { companyAsked } from '../../src/jobs/company-asked';
import { domainOf } from '../../src/research/site';
import { applitrack } from './applitrack';
import { hiringKey, type Hiring } from './hiring';
import { writeWhole } from './kept-files';
import { isNamedFor } from './logo-whose';
import type { Logo } from './logos';
import { nameOn, systemOf } from './systems';

/*
 * Whose the logos are that were found. A site builder or a job system gives a picture of its own to
 * every site that hasn't set one, and it's nobody's logo. It's told by the companies that have it.
 */

/** An employer that has jobs, with the logo that was found for it. */
export interface WithLogo extends Omit<Hiring, 'job'> {
  logo: Logo;
}

/** The most companies on one careers site that can be a group's, with the group's logo for each. */
const FEW = 3;

/** The share of a group's companies that go by a word of its name, at least. */
const MOST = 0.8;
/** The letters of a word that says something in a name, at least: “bank”, and not “the” or “and”. */
const SAYS_SOMETHING = 4;

/** Whether nearly all of some names have a word in common, wherever they have it. */
function haveOneWord(names: readonly string[]): boolean {
  const said = names.flatMap((name) => [...new Set(name.split(' '))]);
  const words = Map.groupBy(said, (word) => word);
  return [...words].some(
    ([word, some]) => word.length >= SAYS_SOMETHING && some.length >= names.length * MOST,
  );
}

const hostOf = (address: string) => domainOf(new URL(address).hostname);

/**
 * Whether a picture is what a site builder or a job system gives to all its sites, by the companies
 * that have it: more than half begin with other words than the rest, so there are three of them at
 * least, no word is in nearly all their names, as in those of a company's agents, they're not all on
 * one site, and it's not from the website of any of them.
 */
function isStock(its: readonly WithLogo[]): boolean {
  const names = [...new Set(its.map(({ employer }) => companyAsked(employer.company)))];
  const isOfOne = new Set(its.map(hiringKey)).size === 1;
  if (isOfOne) return false;
  const first = Map.groupBy(names, (name) => name.split(' ')[0]);
  if (Math.max(...[...first.values()].map((some) => some.length)) * 2 >= names.length) return false;
  if (haveOneWord(names)) return false;
  const from = new Set(its.map(({ logo }) => hostOf(logo.from)?.domain));
  const name = hostOf(its[0]?.logo.from ?? '')?.name ?? '';
  return from.size > 1 || !its.some(({ employer }) => isNamedFor(name, employer.company));
}

/**
 * Whose the logo is of an employer's companies: the only one there, as on every board, or of those on
 * one careers site, any it's named for, and with one of them the few others of what's then a group.
 * The rest are on a site that lists other companies' jobs. Districts share a site on AppliTrack, and
 * are no group: the logo is from its owner's website, so it's the one's it was found for.
 */
function onTheirOwn(its: readonly Hiring[], logo: Logo): readonly Hiring[] {
  const site = its[0]?.goesBy ?? '';
  // On a job system's domain, what's before it says whose it is.
  const system = systemOf(site);
  if (system === applitrack) return its.filter(({ employer }) => employer.company === logo.company);
  const name = system === undefined ? (domainOf(site)?.name ?? '') : nameOn(site);
  const namedFor = its.filter(({ employer }) => isNamedFor(name, employer.company));
  const isGroup = its.length <= FEW && namedFor.length > 0;
  const isTheirs = its.length === 1 || isGroup;
  return isTheirs ? its : namedFor;
}

/** What a picture is known by, which is far shorter than it is. */
const nameOf = (image: string) => createHash('sha256').update(image).digest('base64url');

const at = (folder: string) => join(folder, 'logos', 'stock.json');

/**
 * The stock pictures a folder has come by. They're kept, as the employers that had one are looked at
 * again: once most have found a logo of their own, the few left couldn't tell it's stock.
 */
export class StockPictures {
  readonly #folder: string;
  readonly #names: Set<string>;
  constructor(folder: string) {
    this.#folder = folder;
    const kept = at(folder);
    this.#names = new Set(
      existsSync(kept) ? (JSON.parse(readFileSync(kept, 'utf8')) as string[]) : [],
    );
  }

  get size() {
    return this.#names.size;
  }

  has(image: string): boolean {
    return this.#names.has(nameOf(image));
  }

  /** Whose each logo is that was found, by its employer's key: nobody's where it's stock. */
  shownIn(hiring: readonly Hiring[], logoOf: (key: string) => Logo | undefined): WithLogo[] {
    return [...this.#byPicture(hiring, logoOf)]
      .filter(([image, its]) => !this.has(image) && !isStock(its))
      .flatMap(([, its]) => its);
  }

  /** Learns which of the logos that were found are stock, and gives those it didn't know. */
  learnFrom(
    hiring: readonly Hiring[],
    logoOf: (key: string) => Logo | undefined,
  ): ReadonlySet<string> {
    const more = [...this.#byPicture(hiring, logoOf)].flatMap(([image, its]) =>
      !this.has(image) && isStock(its) ? [image] : [],
    );
    for (const image of more) this.#names.add(nameOf(image));
    return new Set(more);
  }

  save(): void {
    mkdirSync(join(this.#folder, 'logos'), { recursive: true });
    writeWhole(at(this.#folder), [...this.#names].toSorted());
  }

  #byPicture(hiring: readonly Hiring[], logoOf: (key: string) => Logo | undefined) {
    const all = [...Map.groupBy(hiring, hiringKey)].flatMap(([key, its]): WithLogo[] => {
      const logo = logoOf(key);
      return logo === undefined ? [] : onTheirOwn(its, logo).map((one) => ({ ...one, logo }));
    });
    return Map.groupBy(all, ({ logo }) => logo.image);
  }
}
