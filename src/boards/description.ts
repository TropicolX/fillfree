import { z } from 'zod';
import { ask, leverPieces, listedOn } from './lookup';
import type { Posting } from './posting';
import { offerAt, recruiteePosting } from './recruitee';
import { jobsAt, teamtailorPosting } from './teamtailor';
import { unseenIn } from './unseen';

/*
 * A posting's own words, as its employer's board gives them, for the hooks a "why us" answer can
 * draw on: in parts, each
 * under its headings, so the company's own parts can be told from the role's. What a page
 * wouldn't show is left out (`unseenIn`; SPEC 2.4: hidden text never reaches a model).
 */

/**
 * A part of a posting: the headings it's under, outermost first (none for the words before the
 * first), its lines, and where its links go, where it has any.
 */
export interface PostingPart {
  headings: readonly string[];
  lines: readonly string[];
  /** Which of its lines are a list's items, by their place in `lines`, where any are. */
  items?: readonly number[];
  /**
   * Where its links go, in order, each as often as it's linked: only links whose words a page
   * shows, to a whole `http` or `https` address (the company's site is found among them).
   */
  links?: readonly string[];
  /** Whether it's from a piece read `flat`: its heading is the reader's, not the posting's own. */
  flat?: true;
}

/** A part as it's checked where it comes from another page, or from storage. */
export const PostingPartSchema = z
  .object({
    headings: z.array(z.string()).readonly(),
    lines: z.array(z.string()).readonly(),
    items: z.array(z.number().int().nonnegative()).readonly().exactOptional(),
    links: z.array(z.string()).readonly().exactOptional(),
    flat: z.literal(true).exactOptional(),
  })
  .refine(({ lines, items = [] }) => items.every((at) => at < lines.length), {
    error: 'A list item is past the part’s lines.',
  }) satisfies z.ZodType<PostingPart>;

const GreenhouseJob = z.object({ content: z.string() });
const GreenhouseBoard = z.object({
  jobs: z.array(z.object({ id: z.number(), content: z.string().nullish().catch(undefined) })),
});

/** The address of a Greenhouse board's API, for an employer's name there. */
const greenhouseAt = (company: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company)}/jobs`;

/** A Greenhouse job's posting markup, escaped as it gives it; nothing where it doesn't answer. */
export async function greenhouseMarkup(
  company: string,
  job: string,
  send: typeof fetch,
  wait?: number,
): Promise<Markup[] | undefined> {
  const answer = GreenhouseJob.safeParse(
    await ask(`${greenhouseAt(company)}/${encodeURIComponent(job)}`, send, wait),
  ).data;
  return answer === undefined ? undefined : [{ markup: answer.content, escaped: true }];
}

/**
 * Every job's posting markup on a Greenhouse board, by the job's own name there, from one ask of
 * its whole list with them: one request in place of one a job, where many are wanted at once.
 */
export async function greenhouseBoardMarkup(
  company: string,
  send: typeof fetch,
  wait?: number,
): Promise<ReadonlyMap<string, Markup[]> | undefined> {
  const answer = GreenhouseBoard.safeParse(
    await ask(`${greenhouseAt(company)}?content=true`, send, wait),
  ).data;
  return answer === undefined
    ? undefined
    : new Map(
        answer.jobs.flatMap(({ id, content }) =>
          typeof content === 'string' ? [[String(id), [{ markup: content, escaped: true }]]] : [],
        ),
      );
}
const LeverPosting = z.object({
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additional: z.string().nullish(),
});
const AshbyBoard = z.object({
  jobs: z.array(z.object({ id: z.string(), descriptionHtml: z.string().nullish() })),
});
const WorkableBoard = z.object({
  jobs: z.array(z.object({ shortcode: z.string(), description: z.string().nullish() })),
});

/** Elements whose words a line runs on from: anything else is laid out inline. */
const BLOCK =
  'address,article,aside,blockquote,dd,div,dl,dt,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,' +
  'header,li,main,nav,ol,p,pre,section,table,td,th,tr,ul';
/** The longest bold line taken as a heading: measured headings were under 80 characters. */
const HEADING_LENGTH = 80;
/** A bold line alone, as a heading, sits below every numbered heading. */
const BOLD_LEVEL = 7;

/** How deep a numbered heading is; nothing for any other block. */
const levelOf = (block: Element): number | undefined => {
  const numbered = /^H([1-6])$/.exec(block.tagName);
  return numbered?.[1] === undefined ? undefined : Number(numbered[1]);
};

interface Line {
  text: string;
  /** Where it's a heading, how deep. */
  level?: number;
  /** Whether it's in a list's item. */
  item: boolean;
  /** The addresses its links go to. */
  links: string[];
}

/** Where a link goes, where that's a whole web address: a relative one has no page to be from. */
const addressOf = (link: Element): string | undefined => {
  const href = link.getAttribute('href')?.trim() ?? '';
  if (!URL.canParse(href)) return undefined;
  const { protocol } = new URL(href);
  return protocol === 'https:' || protocol === 'http:' ? href : undefined;
};

/**
 * The lines a person reads in some markup, in order: a line a block, and a break within one
 * starts another. A numbered heading is a heading; so is a paragraph whose words are all bold and
 * short, as postings often mark one. A link belongs to the line its first shown words are in.
 */
function linesOf(markup: string): Line[] {
  const page = new DOMParser().parseFromString(markup, 'text/html');
  const { body } = page;
  const unseen = unseenIn(page);
  const walker = page.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (unseen(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const lines: Line[] = [];
  let text = '';
  let block: Element | null = null;
  let bold = true;
  let links: string[] = [];
  const linked = new Set<Element>();
  const end = () => {
    const said = text.replace(/\s+/g, ' ').trim();
    if (said !== '' && block !== null) {
      const numbered = levelOf(block);
      const boldAlone =
        bold && ['P', 'DIV'].includes(block.tagName) && said.length <= HEADING_LENGTH;
      const item = block.closest('li') !== null;
      lines.push(
        numbered !== undefined
          ? { text: said, level: numbered, links, item }
          : boldAlone
            ? { text: said, level: BOLD_LEVEL, links, item }
            : { text: said, links, item },
      );
    }
    text = '';
    bold = true;
    links = [];
  };
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Element) {
      if (node.tagName === 'BR') end();
      continue;
    }
    const words = node.textContent ?? '';
    const here = node.parentElement?.closest(BLOCK) ?? body;
    if (words.trim() === '') {
      if (here === block) text += ' ';
      continue;
    }
    if (here !== block) {
      end();
      block = here;
    }
    text += words;
    if (node.parentElement?.closest('strong, b') == null) bold = false;
    const link = node.parentElement?.closest('a[href]');
    if (link != null && !linked.has(link)) {
      linked.add(link);
      const address = addressOf(link);
      if (address !== undefined) links.push(address);
    }
  }
  end();
  return lines;
}

/**
 * Which reading of markup into parts this is, kept with each posting: a posting kept by an older
 * one is read again. Moved on whenever what `partsOf` gives changes (2: list items; 3: whether it's
 * flat).
 */
export const POSTING_READER = 3;

/**
 * Some markup's lines, in parts under their headings. A heading's links go to the first part
 * under it that has lines, or to the last part where none comes after it. Read `flat`, a heading
 * is a line like the rest.
 */
export function partsOf(markup: string, under: readonly string[] = [], flat?: true): PostingPart[] {
  const parts: PostingPart[] = [];
  const path: { text: string; level: number }[] = [];
  let lines: string[] = [];
  let items: number[] = [];
  let links: string[] = [];
  const headings = () => [...under, ...path.map(({ text }) => text)];
  const close = () => {
    if (lines.length > 0) {
      parts.push({
        headings: headings(),
        lines,
        ...(items.length > 0 && { items }),
        ...(links.length > 0 ? { links } : {}),
        ...(flat && { flat }),
      });
      links = [];
    }
    lines = [];
    items = [];
  };
  for (const line of linesOf(markup)) {
    if (flat || line.level === undefined) {
      if (line.item) items.push(lines.length);
      lines.push(line.text);
      links.push(...line.links);
      continue;
    }
    close();
    const level = line.level;
    while (path.length > 0 && (path.at(-1)?.level ?? 0) >= level) path.pop();
    path.push({ text: line.text.replace(/:\s*$/, ''), level });
    links.push(...line.links);
  }
  close();
  const last = parts.at(-1);
  if (last !== undefined && links.length > 0) {
    parts[parts.length - 1] = { ...last, links: [...(last.links ?? []), ...links] };
  }
  return parts;
}

/** Markup Greenhouse gives escaped, as the markup's own text; markup as it is otherwise. */
const unescaped = (content: string): string =>
  content.includes('<')
    ? content
    : new DOMParser().parseFromString(content, 'text/html').documentElement.textContent;

/**
 * A piece of a posting's markup, with the headings its parts go under. Greenhouse's is escaped. In
 * one that's flat, any heading is a line like the rest, so `under` is all its parts go under.
 */
export interface Markup {
  markup: string;
  under?: readonly string[];
  escaped?: true;
  flat?: true;
}

/** Pieces of a posting's markup, read into parts in order, here: it takes a page's parser. */
export const partsHere = (pieces: readonly Markup[]): PostingPart[] =>
  pieces.flatMap(({ markup, under = [], escaped, flat }) =>
    partsOf(escaped === true ? unescaped(markup) : markup, under, flat),
  );

/**
 * A posting's words in parts, as its employer's board gives them (`postingMarkup`). Its markup is
 * read where `parse` reads it: here, unless there's no parser here, as in Chrome's background.
 */
export async function postingParts(
  posting: Posting,
  send: typeof fetch = fetch,
  parse: (pieces: readonly Markup[]) => PostingPart[] | Promise<PostingPart[]> = partsHere,
): Promise<PostingPart[] | undefined> {
  const pieces = await postingMarkup(posting, send);
  return pieces === undefined ? undefined : parse(pieces);
}

/** Whether a posting could be had from its employer's board at all (`postingMarkup`). */
export const canBeAsked = ({ board, company, job }: Posting): boolean =>
  company !== undefined && job !== undefined && board !== 'workday';

/**
 * A posting's markup, as its employer's board gives it: Greenhouse's content, Lever's description
 * with each of its lists under its own title and its closing part, Ashby's, Workable's and
 * Teamtailor's description, Recruitee's with what it asks for, and Personio's parts, each under its
 * title. Nothing where the board doesn't answer, answers in a shape it doesn't know, hasn't the
 * job, or is one fillfree reads no posting from: Workday's aren't measured.
 */
export async function postingMarkup(
  posting: Posting,
  send: typeof fetch = fetch,
): Promise<readonly Markup[] | undefined> {
  const { board, job } = posting;
  if (posting.company === undefined || job === undefined) return undefined;
  const company = encodeURIComponent(posting.company);
  const id = encodeURIComponent(job);
  switch (board) {
    case 'greenhouse':
      return greenhouseMarkup(posting.company, job, send);
    case 'lever': {
      const host = posting.eu === true ? 'api.eu.lever.co' : 'api.lever.co';
      const answer = LeverPosting.safeParse(
        await ask(`https://${host}/v0/postings/${company}/${id}`, send),
      ).data;
      return answer && leverPieces(answer);
    }
    case 'ashby': {
      const answer = AshbyBoard.safeParse(
        await ask(`https://api.ashbyhq.com/posting-api/job-board/${company}`, send),
      ).data;
      const found = answer?.jobs.find((each) => each.id === job);
      return found && [{ markup: found.descriptionHtml ?? '' }];
    }
    case 'workable': {
      const at = `https://apply.workable.com/api/v1/widget/accounts/${company}?details=true`;
      const answer = WorkableBoard.safeParse(await ask(at, send)).data;
      // Its list has a job again for each place it's in, with the same words.
      const found = answer?.jobs.find((each) => each.shortcode === job);
      return found && [{ markup: found.description ?? '' }];
    }
    case 'recruitee':
      return recruiteePosting(await ask(offerAt(company, id), send));
    case 'teamtailor':
      return teamtailorPosting(await ask(jobsAt(company), send), job);
    case 'personio':
      // Nothing where its words couldn't be had, never that it has none: that would clear one kept.
      return (await listedOn(board, posting.company, send))?.find((each) => each.job === job)
        ?.posting;
    case 'workday':
      return undefined;
  }
}
