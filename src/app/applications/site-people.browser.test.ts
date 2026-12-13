import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { peopleOnPage, peopleOnSite, peoplePagesOf } from './site-people';

/* The people a company's own site names who hire or lead, over a made-up company's pages. */

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

const documentOf = (body: string) =>
  new DOMParser().parseFromString(`<!doctype html><html><body>${body}</body></html>`, 'text/html');

const TEAM = `
  <header><nav><a href="/team">Our Team</a><a href="/about">About Us</a></nav></header>
  <main>
    <h1>Meet The Crew</h1>
    <p>Meet the people who keep the ferries running.</p>
    <section>
      <h2>Leadership</h2>
      <div><h3>Ama Mensah</h3><p>Co-founder &amp; CEO</p></div>
      <div><a href="/team/kofi-asante"><h3>Kofi Asante</h3></a><p>Head of People, Harbourline Ferries</p></div>
      <div><h3>Efua Owusu-Boateng</h3><p>Director, Quality Assurance</p></div>
      <div><h3>Yaw Darko</h3><span>Deck Officer</span><p>Former Head of Talent</p></div>
      <div><h3>Esi Badu</h3><p>CEO, Brightwater</p></div>
      <div><h3>Akosua Mensah</h3><p>leads our people team in Tema</p></div>
      <div><h3>Kojo Antwi</h3></div>
      <div><h3>Ato Kwarteng</h3><p>Senior Director, Talent Acquisition</p></div>
      <ul><li><article><header><h3>Kwame Asare</h3></header><p>Recruiting Lead</p></article></li></ul>
      <div><h3>Nana Kwame</h3><p>Talent Partner</p></div>
      <div><h3>Nana Kwame</h3><p>Talent Partner</p></div>
    </section>
    <section>
      <h2>Our investors</h2>
      <div><h3>Abena Ofori</h3><p>Head of Platform</p></div>
    </section>
  </main>
  <footer><p>Akua Boateng</p><p>Head of Legal</p></footer>`;

describe('the people a page names', () => {
  it('takes a name alone in its element with a title that hires or leads in one of the next', () => {
    expect(
      peopleOnPage(documentOf(TEAM), 'https://www.harbourline.com/team', 'harbourline.com'),
    ).toEqual([
      {
        name: 'Ama Mensah',
        role: 'Co-founder & CEO',
        link: 'https://www.harbourline.com/team#:~:text=Ama%20Mensah',
      },
      {
        name: 'Kofi Asante',
        role: 'Head of People, Harbourline Ferries',
        link: 'https://www.harbourline.com/team/kofi-asante',
      },
      {
        name: 'Efua Owusu-Boateng',
        role: 'Director, Quality Assurance',
        link: 'https://www.harbourline.com/team#:~:text=Efua%20Owusu%2DBoateng',
      },
      {
        name: 'Ato Kwarteng',
        role: 'Senior Director, Talent Acquisition',
        link: 'https://www.harbourline.com/team#:~:text=Ato%20Kwarteng',
      },
      {
        name: 'Kwame Asare',
        role: 'Recruiting Lead',
        link: 'https://www.harbourline.com/team#:~:text=Kwame%20Asare',
      },
      {
        name: 'Nana Kwame',
        role: 'Talent Partner',
        link: 'https://www.harbourline.com/team#:~:text=Nana%20Kwame',
      },
    ]);
  });

  it('finds no one where no name is set out beside a title', () => {
    const story = documentOf(
      '<main><h1>About Us</h1><p>Ama Mensah started the ferries with Kofi Asante, our CEO.</p></main>',
    );
    expect(peopleOnPage(story, 'https://harbourline.com/about', 'harbourline.com')).toEqual([]);
  });
});

describe('the pages a home page links to named for people', () => {
  it('takes up to three on the site, by their words or address', () => {
    const home = documentOf(`
      <nav>
        <a href="/">Home</a><a href="/team">Crew</a><a href="/company/story">Story</a>
        <a href="https://careers.harbourline.com/leadership">Leaders</a><a href="/blog">Our people</a>
        <a href="/about#history">About</a><a href="https://northwind.example/team">Partners</a>
        <a href="mailto:hello@harbourline.com">Email the team</a>
      </nav>`);
    expect(peoplePagesOf(home, 'https://harbourline.com/', 'harbourline.com')).toEqual([
      'https://harbourline.com/team',
      'https://harbourline.com/company/story',
      'https://careers.harbourline.com/leadership',
    ]);
  });
});

describe('the people a company’s site names', () => {
  const SITE = { domain: 'harbourline.com', pages: ['https://harbourline.com/'] };
  const asked = (address: RequestInfo | URL) =>
    address instanceof Request ? address.url : address.toString();
  const page = (body: string, status = 200, kind = 'text/html; charset=utf-8') =>
    new Response(`<!doctype html><html><body>${body}</body></html>`, {
      status,
      headers: { 'content-type': kind },
    });

  it('reads its home page and the pages it links to for people, with no cookies', async () => {
    const send = vi.fn<typeof fetch>((address) => {
      switch (asked(address)) {
        case 'https://harbourline.com/':
          return Promise.resolve(
            page('<a href="/team">Team</a><a href="/about">About</a><a href="/blog">Blog</a>'),
          );
        case 'https://harbourline.com/team':
          return Promise.resolve(page('', 404));
        default:
          return Promise.resolve(page('<h3>Ama Mensah</h3><p>Head of Talent</p>'));
      }
    });
    expect(await peopleOnSite(SITE, send)).toEqual([
      {
        name: 'Ama Mensah',
        role: 'Head of Talent',
        link: 'https://harbourline.com/about#:~:text=Ama%20Mensah',
      },
    ]);
    expect(send.mock.calls.map(([address]) => asked(address))).toEqual([
      'https://harbourline.com/',
      'https://harbourline.com/team',
      'https://harbourline.com/about',
    ]);
    expect(send).toHaveBeenCalledWith(
      'https://harbourline.com/',
      expect.objectContaining({ credentials: 'omit' }),
    );
    expect(logged).toEqual([
      { level: 'warn', message: 'Applications: a page of a company’s site wasn’t read for people' },
    ]);
  });

  it('can’t read a site whose home page doesn’t come, or isn’t a page', async () => {
    await expect(peopleOnSite(SITE, () => Promise.resolve(page('', 500)))).rejects.toThrow(
      'The site answered 500.',
    );
    await expect(
      peopleOnSite(SITE, () => Promise.resolve(page('{}', 200, 'application/json'))),
    ).rejects.toThrow('The site gave application/json, not a page.');
  });
});
