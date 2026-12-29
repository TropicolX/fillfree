import { z } from 'zod';
import { ANY_CASE } from '../feed/employer-board';
import { SAVED_FROM_PAGE } from '../jobs/job';
import { packOf } from './word-index';

/*
 * The logos of the companies with jobs on the board, as they're hosted: each a tile, 88 pixels
 * square, in one of many packs by its company's name. A pack is asked for whole, so what's asked
 * for never says which of its companies it was for.
 */

/** The packs' folder, by the layout they're in, and how many there are. Every one is there. */
const LAYOUT = '1';
export const LOGO_PACKS = 4096;

/** The logos of the companies that go by one name. */
export const LogosOfName = z.object({
  /** Each a WebP file, in base64. */
  images: z.array(z.string()).min(1),
  /**
   * Which is whose, by the employer's name on its board (`employerKey`). A name alone doesn't say
   * whose it is: of the companies on two boards under one, most are two companies.
   */
  of: z.record(z.string(), z.number()),
});
export type LogosOfName = z.infer<typeof LogosOfName>;
/** What a pack holds, by each company's name as it's asked for (`companyAsked`). */
export const LogoPack = z.record(z.string(), LogosOfName);
export type LogoPack = z.infer<typeof LogoPack>;

/** An employer as the packs name it: its board, and its own name there. */
export const employerKey = (board: string, name: string) =>
  `${board}:${ANY_CASE.has(board) ? name.toLowerCase() : name}`;

/** The pack that has a company, by its name as it's asked for. */
export const logoPackOf = (asked: string): number => packOf(asked, LOGO_PACKS);
/** Where a pack is on its host. */
export const logoPackFile = (pack: number): string => `${LAYOUT}/${String(pack)}.json.gz`;

/** The logos a pack has of the companies that go by a name. */
export const logosNamed = (pack: LogoPack, asked: string): LogosOfName | undefined =>
  // Not what every object has, as "constructor" is a name a company can have.
  Object.hasOwn(pack, asked) ? pack[asked] : undefined;

/** Whose logo it is: a company, and its names on the boards a job of its is listed on. */
export interface LogoOf {
  company: string;
  /** Each by `employerKey`: none where it isn't known. */
  employers?: readonly string[] | undefined;
}

/** The logo of a company among those of its name, as an image's address. */
export function logoIn(
  { images, of }: LogosOfName,
  employers: LogoOf['employers'] = [],
): string | undefined {
  const at = employers.map((employer) => of[employer]).find((one) => one !== undefined);
  const image = images[at ?? -1];
  return image === undefined ? undefined : `data:image/webp;base64,${image}`;
}

/**
 * Whose logo a listed job has, by its listings' names (`listedKey`): those of an employer on a board,
 * and not the address of the page a job was saved from.
 */
export const logoOfJob = (job: { company: string; listed: readonly string[] }): LogoOf => ({
  company: job.company,
  employers: job.listed.flatMap((listing) => {
    const [, board, name] = /^([^|]+)\|([^/]+)\//.exec(listing) ?? [];
    if (board === undefined || name === undefined || board === SAVED_FROM_PAGE) return [];
    return [employerKey(board, name)];
  }),
});
