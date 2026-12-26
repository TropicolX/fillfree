import { BOARDS_OWN } from '../permissions/hosts';

/**
 * The employers' own job boards whose addresses fillfree can read: the applicant-tracking sites
 * in SPEC 2.7. A job found on some other board is applied to on one of these, at the employer's
 * own page.
 */
export type Board =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workable'
  | 'workday'
  | 'recruitee'
  | 'teamtailor'
  | 'personio';

/** A posting as its address names it. */
export interface Posting {
  board: Board;
  /**
   * The employer as the board's addresses name it: its board, its company or its tenant. None
   * for a Workable job at its short address, which names the job alone.
   */
  company?: string;
  /** The job as the board names it. None at an employer's front page on the board. */
  job?: string;
  /** Whether the address is the job's application form. */
  applying: boolean;
  /** On the board's EU instance, which has hosts of its own. */
  eu?: true;
}

const GREENHOUSE = /^(?:job-boards|boards)(\.eu)?\.greenhouse\.io$/;
const LEVER = /^jobs(\.eu)?\.lever\.co$/;
const WORKDAY = /^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/;
const WORKDAY_SITE = /^wd\d+\.myworkdaysite\.com$/;
const RECRUITEE = /^([a-z0-9-]+)\.recruitee\.com$/;
/** Those in North America and Australia have hosts a name further: `northwind.na`. */
const TEAMTAILOR = /^(?!(?:na|au)\.)([a-z0-9-]+(?:\.(?:na|au))?)\.teamtailor\.com$/;
/** An employer's page is the same on either. */
const PERSONIO = /^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/;

const inEu = (host: RegExpExecArray) => (host[1] === undefined ? {} : { eu: true as const });

/** A job on an employer's board, or the board's front page when the address names no job. */
const onBoard = (
  board: Board,
  company: string | undefined,
  job: string | undefined,
  applying: boolean,
  more: { eu?: true } = {},
): Posting | undefined => {
  if (company === undefined || company === '') return undefined;
  return job === undefined || job === ''
    ? { board, company, applying: false, ...more }
    : { board, company, job, applying, ...more };
};

/**
 * Greenhouse: `/<board>/jobs/<id>`, on its new and old hosts, and the form an employer's own
 * page holds in a frame, `/embed/job_app?for=<board>&token=<id>`. A job's page is its form.
 */
function greenhouse(url: URL, parts: readonly string[]): Posting | undefined {
  const host = GREENHOUSE.exec(url.hostname);
  if (host === null) return undefined;
  if (parts[0] === 'embed') {
    const job = parts[1] === 'job_app' ? (url.searchParams.get('token') ?? '') : '';
    return onBoard('greenhouse', url.searchParams.get('for') ?? '', job, true, inEu(host));
  }
  const [company, jobs, job] = parts;
  return onBoard('greenhouse', company, jobs === 'jobs' ? job : undefined, true, inEu(host));
}

/** Lever: `/<company>/<posting>`, and its form at `/apply`. */
function lever(url: URL, parts: readonly string[]): Posting | undefined {
  const host = LEVER.exec(url.hostname);
  if (host === null) return undefined;
  const [company, job, last] = parts;
  return onBoard('lever', company, job, last === 'apply', inEu(host));
}

/** Ashby: `/<company>/<posting>`, and its form at `/application`. */
function ashby(url: URL, parts: readonly string[]): Posting | undefined {
  if (url.hostname !== 'jobs.ashbyhq.com') return undefined;
  const [company, job, last] = parts;
  return onBoard('ashby', company, job, last === 'application');
}

/**
 * Workable: `/<company>/j/<code>/`, and its form at `/apply/`; or the job's short address,
 * `/j/<code>`, which is the one Workable's own API gives and names no employer. Its API's own
 * addresses aren't an employer's.
 */
function workable(url: URL, parts: readonly string[]): Posting | undefined {
  if (url.hostname !== 'apply.workable.com' || parts[0] === 'api') return undefined;
  if (parts[0] === 'j') {
    const [, job, last] = parts;
    return job === undefined ? undefined : { board: 'workable', job, applying: last === 'apply' };
  }
  const [company, j, job, last] = parts;
  return onBoard('workable', company, j === 'j' ? job : undefined, last === 'apply');
}

/**
 * Workday: the tenant is the host's first name, or follows `/recruiting/` on its second domain;
 * a job is the last part of `/job/<place>/<title>_<number>`, and its form is under `/apply`.
 * Its pages weren't studied, so this reads no more than that.
 */
function workday(url: URL, parts: readonly string[]): Posting | undefined {
  // With no `/recruiting/` in the path the tenant isn't named: not the path's first part.
  const named = parts.indexOf('recruiting');
  const tenant =
    WORKDAY.exec(url.hostname)?.[1] ??
    (WORKDAY_SITE.test(url.hostname) && named !== -1 ? parts[named + 1] : undefined);
  const from = parts.indexOf('job');
  const apply = from === -1 ? -1 : parts.indexOf('apply', from);
  const applying = apply !== -1;
  const upTo = applying ? apply : parts.length;
  const job = from === -1 || upTo - from < 2 ? undefined : parts[upTo - 1];
  return onBoard('workday', tenant, job, applying);
}

/**
 * Recruitee: the employer is the host's first name, its job `/o/<job>`, and that one's form at
 * `/c/new`, both after `/l/<language>` in any but the site's first. An employer with its jobs on a
 * site of its own is led there from here, and there the address names no employer.
 */
function recruitee(url: URL, parts: readonly string[]): Posting | undefined {
  const company = RECRUITEE.exec(url.hostname)?.[1];
  if (company === undefined || BOARDS_OWN.has(company)) return undefined;
  const [o, job, ...form] = parts[0] === 'l' ? parts.slice(2) : parts;
  return onBoard('recruitee', company, o === 'o' ? job : undefined, form.join('/') === 'c/new');
}

/**
 * Teamtailor: the employer is the host's first name, its job `/jobs/<id>-<title>`, whose ID alone
 * leads there too, and that one's form at `/applications/new`, all after `/<language>` in any but
 * the site's first.
 */
function teamtailor(url: URL, parts: readonly string[]): Posting | undefined {
  const company = TEAMTAILOR.exec(url.hostname)?.[1];
  if (company === undefined || BOARDS_OWN.has(company.split('.')[0] ?? '')) return undefined;
  const [jobs, job, ...form] = parts[1] === 'jobs' ? parts.slice(1) : parts;
  const id = jobs === 'jobs' ? /^\d+(?=-|$)/.exec(job ?? '')?.[0] : undefined;
  return onBoard('teamtailor', company, id, form.join('/') === 'applications/new');
}

/** Personio: the employer is the host's first name, its job `/job/<id>`, its form `/apply` on. */
function personio(url: URL, parts: readonly string[]): Posting | undefined {
  const [job, id, form] = parts;
  const isJob = job === 'job' && /^\d+$/.test(id ?? '');
  const company = PERSONIO.exec(url.hostname)?.[1];
  return onBoard('personio', company, isJob ? id : undefined, form === 'apply');
}

/** A part of an address as it's written, or as it stands when it isn't properly encoded. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * The posting an address is, on one of the employers' boards: which board, which employer, which
 * job, and whether it's the job's application form. Nothing for any other site, for an address
 * that names no employer, or for one that isn't `https`.
 */
export function postingAt(address: string): Posting | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== 'https:') return undefined;
  const parts = url.pathname.split('/').filter(Boolean).map(decoded);
  return (
    greenhouse(url, parts) ??
    lever(url, parts) ??
    ashby(url, parts) ??
    workable(url, parts) ??
    workday(url, parts) ??
    recruitee(url, parts) ??
    teamtailor(url, parts) ??
    personio(url, parts)
  );
}

/**
 * The posting an address is on a board whose pages were studied, so what's beside an application
 * there is known: all of them but Workday's.
 */
export function studiedAt(address: string | undefined): Posting | undefined {
  const posting = address === undefined ? undefined : postingAt(address);
  return posting?.board === 'workday' ? undefined : posting;
}

/**
 * The boards an application is sent on in "Submit for me" (SPEC 4.9): the ones whose forms have
 * been studied. On any other, as on an employer's own site, the person presses the submit.
 */
const SENT_ON: ReadonlySet<Board> = new Set([
  'greenhouse',
  'lever',
  'ashby',
  'workable',
  'workday',
]);

/** Whether an address is on a board an application is sent on in "Submit for me". */
export function isSentOn(address: string): boolean {
  const posting = postingAt(address);
  return posting !== undefined && SENT_ON.has(posting.board);
}

/**
 * Whether two postings are the same job on one board, whichever of its pages each is. Where one
 * names no employer, as Workable's short address doesn't, the job's own ID says it.
 */
export const sameJob = (one: Posting, other: Posting | undefined): boolean =>
  other?.board === one.board &&
  (one.company === undefined || other.company === undefined || other.company === one.company) &&
  other.job === one.job &&
  other.eu === one.eu;

/**
 * Whether an address is the page a board moves to once an application is in: Greenhouse's
 * `/confirmation`, after the job or after the form an employer's own page holds in a frame, and
 * Lever's `/thanks`. The employer writes what the page says, but not where it is. The other
 * boards say it at the form's own address.
 */
export function thanksAt(address: string): boolean {
  const posting = postingAt(address);
  if (posting?.job === undefined) return false;
  const last = new URL(address).pathname.split('/').findLast((part) => part !== '');
  if (posting.board === 'greenhouse') return last === 'confirmation';
  return posting.board === 'lever' && last === 'thanks';
}

/**
 * The job's application form, where `address` is its posting on a board and the form is a page of
 * its own there, as on every board but Greenhouse, whose posting holds it. Nothing for the form
 * itself, or an address on no board.
 */
export function formAway(address: string): string | undefined {
  const posting = postingAt(address);
  // Greenhouse's posting is its form, at whichever of its hosts.
  if (posting === undefined || posting.applying || posting.board === 'greenhouse') return undefined;
  const form = applicationOf(posting);
  if (form === undefined) return undefined;
  const page = (at: string) => {
    const url = new URL(at);
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  };
  return page(form) === page(address) ? undefined : form;
}

/**
 * Whether an address on a board is a job's application form itself, so a page there with no
 * question on it yet is still drawing them. Not the page a board moves to once it's sent.
 */
export function formAt(address: string): boolean {
  const posting = postingAt(address);
  return posting?.job !== undefined && posting.applying && !thanksAt(address);
}

/**
 * The address of a posting's application form on its board, made from its parts, so a listing
 * leads to the form whatever address it was found at. Greenhouse's is the one an employer's own
 * page holds in a frame: the same page as the posting's, but it stays there, where a posting can
 * move to the employer's own site, which fillfree may not see. Nothing for a front page, or for
 * Workday, whose addresses hold a site and a place that a posting's parts don't.
 */
export function applicationOf(posting: Posting): string | undefined {
  const { board, job } = posting;
  if (job === undefined) return undefined;
  // The job's short address, as Workable's own API gives its form: it needs no employer.
  if (board === 'workable') return `https://apply.workable.com/j/${job}/apply`;
  if (posting.company === undefined) return undefined;
  const company = encodeURIComponent(posting.company);
  const eu = posting.eu === true ? '.eu' : '';
  if (board === 'greenhouse') {
    return `https://job-boards${eu}.greenhouse.io/embed/job_app?for=${company}&token=${job}`;
  }
  if (board === 'lever') return `https://jobs${eu}.lever.co/${company}/${job}/apply`;
  if (board === 'ashby') return `https://jobs.ashbyhq.com/${company}/${job}/application`;
  if (board === 'recruitee') return `https://${company}.recruitee.com/o/${job}/c/new`;
  if (board === 'teamtailor')
    return `https://${company}.teamtailor.com/jobs/${job}/applications/new`;
  if (board === 'personio') return `https://${company}.jobs.personio.de/job/${job}/apply`;
  return undefined;
}
