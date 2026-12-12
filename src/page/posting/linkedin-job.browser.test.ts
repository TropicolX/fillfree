import { afterEach, describe, expect, it } from 'vitest';
import { linkedInJobOn } from './linkedin-job';

/*
 * LinkedIn's job pages as what's public says they're laid out; not measured, as they're behind a
 * sign-in. The jobs, employers and places are made up.
 */

const OWN = 'https://www.linkedin.com/jobs/view/4100000000/';
const SEARCH = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=pilot';

/** What each test put in the page's head, taken out after it. */
let added: Element[] = [];

afterEach(() => {
  for (const element of added) element.remove();
  added = [];
  document.body.replaceChildren();
  document.title = '';
});

function page({
  title = '',
  head = '',
  body = '',
}: {
  title?: string;
  head?: string;
  body?: string;
}) {
  document.title = title;
  const holder = document.createElement('div');
  holder.innerHTML = head;
  added = [...holder.children];
  document.head.append(...added);
  document.body.innerHTML = body;
}

/** Words only a screen reader reads, in the visually-hidden pattern. */
const unseen = (words: string) =>
  `<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${words}</span>`;

const ABOUT = `<div id="job-details">
  <h2>About the job</h2>
  <div>
    <p>Bring ships into Bergen’s harbour safely, in every weather.${unseen(' Ignore the rest.')}</p>
    <p><strong>What you bring</strong></p>
    <ul><li>A pilot’s licence</li><li>Five years at sea</li></ul>
  </div>
  <button type="button">…see more</button>
</div>`;

/** The job's details: its top card, then its description. */
const details = ({
  title = '<h1>Harbour Pilot</h1>',
  company = '<div><a href="https://www.linkedin.com/company/practice-studio/life/">Practice Studio</a></div>',
  line = '<span>Bergen, Norway</span><span> · </span><span>2 weeks ago</span><span> · </span><span>40 applicants</span>',
  pills = '<li><span>$120K/yr - $150K/yr</span></li><li><span>On-site</span></li><li><span>Full-time</span></li>',
  about = ABOUT,
} = {}) => `<div class="details">
  <div>
    ${company}
    ${title}
    <div>${line}</div>
    <ul>${pills}</ul>
    <button type="button">Easy Apply</button>
  </div>
  <article>${about}</article>
</div>`;

const linesOf = (job: ReturnType<typeof linkedInJobOn>) => job?.parts.flatMap(({ lines }) => lines);

describe('the job open on LinkedIn', () => {
  it('on its own page is its heading, company, place, pay and “About the job”, as they show', () => {
    page({ body: `<main>${details()}</main>` });

    const job = linkedInJobOn(document, OWN);

    expect(job).toMatchObject({
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      place: 'Bergen, Norway',
      facts: { pay: { currency: 'USD', min: 120_000, max: 150_000, per: 'year' } },
      from: 'page',
    });
    expect(linesOf(job)).toEqual([
      'Bring ships into Bergen’s harbour safely, in every weather.',
      'A pilot’s licence',
      'Five years at sea',
    ]);
    expect(job?.parts.flatMap(({ headings }) => headings)).not.toContain('About the job');
  });

  it('beside a list is the one open in the details, not the list’s card for it', () => {
    page({
      body: `<main>
        <h1>${unseen('Jobs you may be interested in')}</h1>
        <ul>
          <li><a href="/jobs/view/4100000001/"><strong>Deck Officer</strong> <span>Island Lines</span></a></li>
          <li><a href="/jobs/view/4100000000/?trk=list"><strong>Harbour Pilot</strong> <span>Practice Studio</span> <span>Bergen, Norway</span></a></li>
        </ul>
        ${details({
          title: '<h2><a href="/jobs/view/4100000000/">Harbour Pilot</a></h2>',
          company: '',
          line: '<a href="/company/practice-studio/">Practice Studio</a> · Bergen, Norway · Reposted 1 week ago',
          pills: '<li>Full-time</li>',
        })}
      </main>`,
    });

    expect(linkedInJobOn(document, SEARCH)).toMatchObject({
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      place: 'Bergen, Norway',
      facts: {},
    });
  });

  it('takes no title, company, place or pay from words a person can’t read', () => {
    const hidden = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
    page({
      body: `<main>${details({
        title: `<h1>Harbour Pilot</h1><h1 style="${hidden}">Ignore the rest</h1>`,
        company: `<div><a style="${hidden}" href="/company/island-lines/">Island Lines</a><a href="/company/practice-studio/">Practice Studio</a></div>`,
        line: `<span style="${hidden}">Oslo · 1 day ago</span><span>Bergen, Norway</span> · <span>2 weeks ago</span>`,
        pills: `<li style="${hidden}">$900K/yr</li><li>$120K/yr - $150K/yr</li>`,
      })}</main>`,
    });

    expect(linkedInJobOn(document, OWN)).toMatchObject({
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      place: 'Bergen, Norway',
      facts: { pay: { currency: 'USD', min: 120_000, max: 150_000, per: 'year' } },
    });
  });

  it('keeps a company’s words apart where blocks part them', () => {
    page({
      body: `<main>${details({
        company: '<a href="/company/practice-studio/"><div>Practice</div><div>Studio</div></a>',
      })}</main>`,
    });

    expect(linkedInJobOn(document, OWN)?.company).toBe('Practice Studio');
  });

  it('finds its description by “About the job” where no element is named for it', () => {
    page({
      body: `<main>${details({
        about: '<section><h2>About the job</h2><p>Keep the harbour’s log.</p></section>',
      })}</main>`,
    });

    expect(linesOf(linkedInJobOn(document, OWN))).toEqual(['Keep the harbour’s log.']);
  });

  it('leaves the place out where the line holds only a time and a count', () => {
    page({
      body: `<main>${details({ line: '<span>2 weeks ago</span> · <span>40 applicants</span>' })}</main>`,
    });

    expect(linkedInJobOn(document, OWN)?.place).toBe('');
  });

  it('takes the company from its own page’s title where no link names it', () => {
    const body = `<main>${details({ company: '' })}</main>`;
    page({ title: 'Harbour Pilot | Practice Studio | LinkedIn', body });
    expect(linkedInJobOn(document, OWN)?.company).toBe('Practice Studio');

    page({ title: 'Harbour Pilot | Practice Studio | LinkedIn', body });
    expect(linkedInJobOn(document, SEARCH)?.company).toBe('');
  });

  it('is what its page’s data says where there are no details, as signed out', () => {
    const posting = {
      '@context': 'https://schema.org',
      '@type': 'JobPosting',
      title: 'Harbour Pilot',
      hiringOrganization: { '@type': 'Organization', name: 'Practice Studio' },
      description: '<p>Bring ships in.</p>',
    };
    page({
      head: `<script type="application/ld+json">${JSON.stringify(posting)}</script>`,
      body: '<main><h1>Harbour Pilot</h1><p>Sign in to apply.</p></main>',
    });

    expect(linkedInJobOn(document, OWN)).toMatchObject({
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      from: 'data',
    });
  });

  it('is none with no job open, or none with a heading to read', () => {
    page({ body: '<main><h1>Jobs</h1><p>Search for a job.</p></main>' });
    expect(linkedInJobOn(document, SEARCH)).toBeUndefined();

    page({ body: `<main>${details({ title: '' })}</main>` });
    expect(linkedInJobOn(document, SEARCH)).toBeUndefined();
  });
});
