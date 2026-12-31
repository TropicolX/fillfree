/*
 * A job as AppliTrack (Frontline Recruiting and Hiring) writes it into a page, which is the same in
 * a district's whole list, as the job board's collector reads it, and on the job's own page, as
 * it's opened here: a table with its title, what it says under names of theirs, and its words.
 */

export const APPLITRACK = 'www.applitrack.com';

/** Where each job starts. */
const EACH = /(?=<ul class=["']postingsList["'])/;
/** Where what a job says ends, and the ways to share it start. */
const SHARED = /<div class=["']label["'] align=["']right["']/;

/** The jobs on a page, each as it's written there up to the ways to share it. */
export const jobsOn = (page: string): string[] =>
  page
    // A space as it's mostly written there. Only a browser reads it so.
    .replace(/&nbsp(?!;)/g, '&nbsp;')
    .split(EACH)
    .slice(1)
    .map((job) => job.split(SHARED, 1)[0] ?? '');

/** Each thing a job says under a name: "Date Posted:", "Location:", "District:". */
const LABELLED = /<li><span class=["']label["'][^>]*>([^<]*):\s*<\/span>([\s\S]*?)<\/li>/g;
/** What a job says under each name, as it's marked up there. */
export const labelled = (job: string): ReadonlyMap<string, string> =>
  new Map([...job.matchAll(LABELLED)].map(([, label = '', said = '']) => [label.trim(), said]));

/** The table a job starts with: its title, its number and the button to apply. */
const HEAD = /<table class=["']title["'][\s\S]*?<\/table>/;
/** What shows a job's description, and its start, which is hidden until that's pressed. */
const TOGGLE =
  /<span class=["']label["'][^>]*>[^<]*<\/span><span[^>]*><a href=["']javascript:[\s\S]*?<\/a>/g;
const HIDDEN = /<span id=["']DescriptionText[^>]*>/g;

/** A job's words, marked up, without what it says under names of theirs. */
export const wordsOf = (job: string): string =>
  job.replace(HEAD, '').replace(LABELLED, '').replace(TOGGLE, '').replace(HIDDEN, '<span>');

/** Where the site's own script asks for a job, to write it into the job's page. */
export const jobAsked = ({ origin, pathname, searchParams }: URL): string =>
  `${origin}/${pathname.split('/')[1] ?? ''}/onlineapp/jobpostings/Output.asp?` +
  `AppliTrackJobId=${searchParams.get('AppliTrackJobId') ?? ''}` +
  '&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1&embed=1';

/**
 * What's shown before a job's words: the school it's at, where the board has the district's town,
 * and its dates. The title, the district and the day it was posted are there already.
 */
const SHOWN = ['Location', 'Date Available', 'Closing Date'];

/** The posting of the job on a page asked for so: nothing where it's no longer there. */
export function postingAsked(page: string): string {
  const [job = ''] = jobsOn(page);
  const says = labelled(job);
  const shown = SHOWN.flatMap((label) => {
    const said = says.get(label);
    // On one line, where it's under its name there.
    return said === undefined ? [] : [`<p>${label}: ${said.replace(/<br\s*\/?>/g, ' ')}</p>`];
  });
  return `${shown.join('')}${wordsOf(job)}`;
}
