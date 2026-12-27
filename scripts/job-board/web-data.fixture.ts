import { gzipSync } from 'node:zlib';

/* A made-up file of what pages say of their jobs, a line for each thing said. */

const IS_A = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>';

export const quad = (of: string, property: string, said: string, page: string) =>
  `${of} ${property.startsWith('<') ? property : `<http://schema.org/${property}>`} ${said} <${page}>   .`;

/** A page with jobs on it, each by its title and who's hiring. */
export const jobsPage = (page: string, ...jobs: { title: string; company?: string }[]): string[] =>
  jobs.flatMap(({ title, company }, i) => {
    const job = `_:job${String(i)}`;
    const org = `_:org${String(i)}`;
    return [
      quad(job, IS_A, '<http://schema.org/JobPosting>', page),
      quad(job, 'title', JSON.stringify(title), page),
      quad(job, 'description', '"<p>5 years of Kotlin</p>"@en', page),
      ...(company === undefined
        ? []
        : [
            quad(job, 'hiringOrganization', org, page),
            quad(org, IS_A, '<http://schema.org/Organization>', page),
            quad(org, 'name', JSON.stringify(company), page),
          ]),
    ];
  });

/** The web, with these files of it by their names; there's nothing at any other. */
export function webOf(files: Record<string, readonly string[]>) {
  const asked: string[] = [];
  const send: typeof fetch = (address) => {
    const part = /\/JobPosting\/(\w+)\.gz$/.exec(new Request(address).url)?.[1] ?? '';
    asked.push(part);
    const lines = files[part];
    return Promise.resolve(
      lines === undefined
        ? new Response('', { status: 503 })
        : new Response(new Uint8Array(gzipSync(lines.join('\n')))),
    );
  };
  return { send, asked };
}
