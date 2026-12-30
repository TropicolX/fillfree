import { describe, expect, it } from 'vitest';
import { partsHere } from '../../boards/description';
import { postingOnPage } from './posting-on-page';

/* Made-up pages of employers' own sites, each laid out as many real ones are. */

/** A posting long enough to be all of one, and the lines it's shown as. */
const SAILS =
  '<h2>What you’ll do</h2><p>You’ll say when each ferry can sail: what the tide does, how deep ' +
  'the channel is, and who’s on the quay. You’ll go out with the pilots once a week.</p>' +
  '<ul><li>Turn soundings into charts a captain can trust at night.</li></ul>';
const AS_LINES = [
  'What you’ll do',
  'You’ll say when each ferry can sail: what the tide does, how deep the channel is, and who’s on ' +
    'the quay. You’ll go out with the pilots once a week.',
  'Turn soundings into charts a captain can trust at night.',
];

/** A job's data, as a page has it for search engines. */
const inData = (description: string) => {
  const posting = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: 'Tide Analyst',
  };
  const data = JSON.stringify({ ...posting, description }).replaceAll('<', '\\u003c');
  return `<script type="application/ld+json">${data}</script>`;
};

/** The lines of a page's posting, as fillfree shows them: none where it reads none. */
function linesOf(markup: string, title = 'Tide Analyst') {
  const page = new DOMParser().parseFromString(markup, 'text/html');
  const posting = postingOnPage(page, title);
  if (posting === undefined) return undefined;
  return partsHere([{ markup: posting }]).flatMap(({ headings, lines }) => [
    ...headings.slice(-1),
    ...lines,
  ]);
}

const TITLE = '<h1>Tide Analyst</h1>';

describe('the posting on an employer’s own page', () => {
  it('is what the page’s data says, whatever else is on the page', () => {
    const more = '<p>We have sailed for a hundred years.</p>'.repeat(20);
    expect(linesOf(`${inData(SAILS)}<nav>Jobs</nav>${TITLE}${more}`)).toEqual(AS_LINES);
  });

  it('is in marks on the page’s tags, by what each says it is', () => {
    const marked = (inside: string) =>
      `<div itemscope itemtype="https://schema.org/JobPosting"><b itemprop="title">Tide Analyst</b>
        <div itemprop="hiringOrganization" itemscope itemtype="https://schema.org/Organization">
          <p itemprop="description">${'We have sailed for a hundred years. '.repeat(20)}</p></div>
        ${inside}</div><p>Boats</p>`;
    expect(linesOf(marked(`<div itemprop="description">${SAILS}</div>`))).toEqual(AS_LINES);
    // The longest of two, as some say it once for the page's head.
    const first = '<p itemprop="description">Tides.</p>';
    expect(linesOf(marked(`${first}<div itemprop="description">${SAILS}</div>`))).toEqual(AS_LINES);
    const content = SAILS.replaceAll('"', '&quot;');
    expect(linesOf(marked(`<meta itemprop="description" content="${content}">`))).toEqual(AS_LINES);
  });

  it('is all in the posting’s tag on SAP’s sites, which don’t say which part it is', () => {
    const page = (shell: string) =>
      `<div class="${shell}"><div itemscope itemtype="http://schema.org/JobPosting">${SAILS}</div>
        </div>`;
    expect(linesOf(page('jobDisplayShell'))).toEqual(AS_LINES);
    expect(linesOf(page('shell'))).toBeUndefined();
  });

  it('is what comes after the job’s title where neither says it, or the data has one line', () => {
    const page = `<header><a href="/">Boats</a></header><main><p>All jobs</p>${TITLE}${SAILS}</main>
      <p>More of the site</p>`;
    expect(linesOf(page)).toEqual(AS_LINES);
    expect(linesOf(inData('Say when each ferry can sail.') + page)).toEqual(AS_LINES);
  });

  it('is on the rest of the page where its title is in a part with little else', () => {
    expect(linesOf(`<main>${TITLE}<p>Ystad</p></main><section>${SAILS}</section>`)).toEqual([
      'Ystad',
      ...AS_LINES,
    ]);
  });

  it('comes after the heading most like the title, of any that are', () => {
    const page = `<h1>Work with us</h1><p>We sail.</p><h2>Analyst</h2><p>Kelp.</p>
      <h2>Tide Analyst (f/m/d)</h2>${SAILS}`;
    expect(linesOf(page)).toEqual(AS_LINES);
    expect(linesOf(page, 'Night Cook on the Ystad ferry')).toBeUndefined();
    expect(linesOf(page, 'Tide Purser on the Ystad ferry')).toBeUndefined();
    // The most of its words, then the fewest others.
    const other = '<p>Kelp.</p>';
    const words = `<h2>Tide Analyst</h2>${other}<h2>Night Tide Analyst (f/m/d)</h2>${SAILS}`;
    expect(linesOf(words, 'Night Tide Analyst')).toEqual(AS_LINES);
    const others = `<h2>Tide Analyst and Night Cook at Northwind</h2>${other}${TITLE}${SAILS}`;
    expect(linesOf(others)).toEqual(AS_LINES);
  });

  it('leaves out what’s round it: menus, forms, cookies, the foot and other jobs', () => {
    const others = ['Night Cook', 'Purser', 'Deckhand'].map((job) => `<li><a href="/">${job}</a>`);
    const page = `${TITLE}<ul><li><a href="/">Share</a><li><a href="/">Post</a>
      <li><a href="/">Send</a></ul>${SAILS}<form><p>Your name</p></form>
      <nav><a href="/">Next job</a></nav><div><h3>Jobs like it</h3><ul>${others.join('')}</ul></div>
      <div id="CookieBar"><p>We use some.</p></div><div class="site-footer">Northwind</div>
      <p hidden>Not yet</p><div role="dialog">Stay a while</div><footer>Boats</footer>`;
    expect(linesOf(page)).toEqual(AS_LINES);
  });

  it('keeps a posting that’s in a form with its title, as some sites have all of a page', () => {
    const page = `<form><div>${TITLE}</div>${SAILS}</form><form><p>Your name</p></form>`;
    expect(linesOf(page)).toEqual(AS_LINES);
  });

  it('keeps a posting that’s in a part named for the foot, or among more words of other jobs', () => {
    const named = `<div class="has-footer">${TITLE}<div class="above-footer">${SAILS}</div></div>`;
    expect(linesOf(named)).toEqual(AS_LINES);
    const other = `<li><a href="/">Night Cook on the ferry that sails from Ystad at ten</a>`;
    const page = `${TITLE}<div>${SAILS}<ul>${other.repeat(20)}</ul></div>`;
    expect(linesOf(page)).toEqual(AS_LINES);
  });

  it('keeps a posting with a few links of its own', () => {
    const links =
      '<p>Read of <a href="/a">us</a>, <a href="/b">the boats</a>, <a href="/c">Ystad</a>.</p>';
    expect(linesOf(`${TITLE}<div>${SAILS}${links}</div>`)).toEqual([
      ...AS_LINES,
      'Read of us, the boats, Ystad.',
    ]);
    const alone = '<div><a href="/a">All of it in the harbour’s own words</a></div>';
    expect(linesOf(`${TITLE}<div>${SAILS}${alone}</div>`)).toEqual([
      ...AS_LINES,
      'All of it in the harbour’s own words',
    ]);
  });

  it('is the data’s one line where the page says no more', () => {
    const line = 'Say when each ferry can sail.';
    expect(linesOf(`${inData(line)}${TITLE}<p>Ystad</p>`)).toEqual([line]);
  });

  it('is none where the page says nothing of the job', () => {
    expect(linesOf('')).toBeUndefined();
    expect(linesOf('<div id="root"></div><script>start()</script>')).toBeUndefined();
    expect(linesOf(`${inData(' ')}${TITLE}<p>Ystad</p>`)).toBeUndefined();
    expect(linesOf(`<h1>This job has closed</h1>${SAILS}`)).toBeUndefined();
    expect(linesOf(`${TITLE}<div hidden>${SAILS}</div>`)).toBeUndefined();
  });
});
