import { describe, expect, it } from 'vitest';
import { rulesIn } from './robots';

const SITE = 'https://careers.northwind.example';
/** Which of some paths a robots.txt lets the collector ask for. */
const allowed = (robots: string, ...paths: string[]) => {
  const { mayAsk } = rulesIn(robots, SITE);
  return paths.filter((path) => mayAsk(`${SITE}${path}`));
};

describe('what a robots.txt lets the collector ask for', () => {
  it('is all of a site that says nothing, or nothing of any program', () => {
    expect(allowed('', '/', '/jobs/1')).toHaveLength(2);
    expect(allowed('User-agent: *\nDisallow:', '/', '/jobs/1')).toHaveLength(2);
    expect(allowed('User-agent: someone-else\nDisallow: /', '/jobs/1')).toHaveLength(1);
  });

  it('is none of one that asks every program to keep out', () => {
    expect(allowed('User-agent: *\nDisallow: /', '/', '/jobs/1')).toEqual([]);
  });

  it('goes by the longest rule about a page, and the kinder of two as long', () => {
    const robots = `User-agent: *
      Disallow: /jobs
      Allow: /jobs/open/
      Disallow: /jobs/open/drafts
      Disallow: /about
      Allow: /about`;
    expect(allowed(robots, '/jobs/1', '/jobs/open/1', '/jobs/open/drafts/1', '/about')).toEqual([
      '/jobs/open/1',
      '/about',
    ]);
  });

  it('reads a pattern: anything for a star, and the end for a dollar', () => {
    const robots = `User-agent: *
      Disallow: /*/apply
      Disallow: /*.pdf$
      Disallow: *?page=
      Disallow: /thanks$
      Disallow: /*-old*-old-`;
    const open = ['/jobs/1', '/jobs/ship.pdf?v=2', '/apply', '/thanks/all', '/1-old-'];
    const closed = ['/jobs/1/apply', '/jobs/ship.pdf', '/jobs?page=2', '/thanks', '/1-old-2-old-'];
    expect(allowed(robots, ...open, ...closed)).toEqual(open);
  });

  it('answers at once, however a pattern is written', () => {
    const robots = `User-agent: *\nDisallow: /${'*a'.repeat(200)}b$`;
    expect(allowed(robots, `/${'a'.repeat(5000)}`)).toHaveLength(1);
  });

  it('knows a path however its letters are written', () => {
    const robots = 'User-agent: *\nDisallow: /büro\nDisallow: /k%C3%BCste';
    expect(allowed(robots, '/büro/1', '/b%C3%BCro/1', '/küste', '/hafen')).toEqual(['/hafen']);
  });

  it.each([
    ['an escape in small letters', 'Disallow: /a%2fb', '/a%2Fb'],
    ['a letter that needs no escape', 'Disallow: /a%2D%62', '/a-b/1'],
    ['an escaped dollar, which is no end', 'Disallow: /a%24', '/a$/1'],
    ['an escape that spells no letter beside it', 'Disallow: /search?q=%2F', '/search?q=%2F%E9'],
    ['a star in the page’s own address', 'Disallow: /a%2Ab', '/a*b'],
    ['an escaped star, which is only a star', 'Disallow: /\nAllow: /a%2Ab', '/aXXb'],
    ['a longer rule with fewer escapes', 'Disallow: /büro/x\nAllow: /b%C3%BCro', '/büro/x1'],
  ])('keeps out by %s', (_, rules, path) => {
    expect(allowed(`User-agent: *\n${rules}`, path)).toEqual([]);
  });

  it('goes by the rules that name the collector, where there are some', () => {
    const robots = `User-agent: *
      Disallow: /

      User-agent: Job-Board-Collector
      Sitemap: ${SITE}/sitemap.xml
      Host: northwind.example
      User-agent: Another-One
      Disallow: /drafts`;
    expect(allowed(robots, '/jobs/1', '/drafts/1')).toEqual(['/jobs/1']);
  });

  it('takes the rules for any program from everywhere in the file', () => {
    const robots = `# Welcome
      User-agent: *  # all of you
      Disallow: /drafts # not ready
      Sitemap: ${SITE}/sitemap.xml
      Disallow: /old

      user-agent: someone-else
      disallow: /

      USER-AGENT: *
      DISALLOW: /private`;
    expect(allowed(robots, '/jobs', '/drafts', '/old', '/private')).toEqual(['/jobs']);
  });
});

describe('what else a robots.txt says', () => {
  it('is where the site’s sitemaps are, wherever in it they’re named', () => {
    const robots = `Sitemap: ${SITE}/a.xml
      User-agent: someone-else
      sitemap: /b.xml
      Sitemap:
      Sitemap: https://
      Disallow: /
      Sitemap: https://files.example/c.xml?for=northwind`;
    expect(rulesIn(robots, SITE).sitemaps).toEqual([
      `${SITE}/a.xml`,
      `${SITE}/b.xml`,
      'https://files.example/c.xml?for=northwind',
    ]);
  });

  it('is how long to leave between two requests, where it asks for that', () => {
    const robots =
      'User-agent: hurried\nCrawl-delay: 60\nUser-agent: *\nCrawl-delay: 2.5\nAllow: /';
    expect(rulesIn(robots, SITE).gap).toBe(2500);
    expect(rulesIn('User-agent: *\nCrawl-delay: soon', SITE).gap).toBeUndefined();
  });

  it('is nothing where a page is there in its place', () => {
    const page = '<!doctype html>\n<title>Not found</title>\n<p style="color: red">Sorry</p>';
    expect(rulesIn(page, SITE).sitemaps).toEqual([]);
    expect(allowed(page, '/jobs/1')).toHaveLength(1);
  });
});
