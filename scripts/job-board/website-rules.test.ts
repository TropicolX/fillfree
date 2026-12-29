import { describe, expect, it } from 'vitest';
import type { Answer, Ask } from './ask';
import { RulesOfWebsites } from './website-rules';

const [SITE, WWW] = ['https://kelpline.example', 'https://www.kelpline.example'];
const answered = (data: string, from?: string): Answer => ({
  ...{ kind: 'answered', data },
  ...(from !== undefined && { from }),
});

/** The rules of websites that answer so, by the address of each one's robots.txt. */
function rulesOf(robots: Record<string, Answer>) {
  const asked: string[] = [];
  const ask: Ask = (address, what, within) => {
    expect([what, within]).toEqual(['file', { once: true }]);
    asked.push(address);
    return Promise.resolve(robots[address] ?? { kind: 'gone' });
  };
  return { rules: new RulesOfWebsites(ask), asked };
}

describe('what a website lets a program do', () => {
  it('is what its robots.txt says, asked for once', async () => {
    const said = 'User-agent: *\nCrawl-delay: 3\nDisallow: /crew';
    const { rules, asked } = rulesOf({ [`${SITE}/robots.txt`]: answered(said) });
    expect(rules.had(SITE)).toBeUndefined();
    const its = await rules.of(SITE);
    expect(its).toMatchObject({ there: SITE, gap: 3000 });
    expect(its?.mayAsk(`${SITE}/crew`)).toBe(false);
    expect(its?.mayAsk(`${SITE}/careers`)).toBe(true);
    expect(await rules.of(SITE)).toBe(its);
    expect(rules.had(SITE)).toBe(its);
    expect(asked).toHaveLength(1);
  });

  it('is by the one it leads to, which is then not asked again', async () => {
    const said = answered('User-agent: *\nDisallow: /', `${WWW}/robots.txt`);
    const { rules, asked } = rulesOf({ [`${SITE}/robots.txt`]: said });
    const its = await rules.of(SITE);
    expect(its?.there).toBe(WWW);
    expect(its?.mayAsk(`${WWW}/`)).toBe(false);
    expect(await rules.of(WWW)).toBe(its);
    expect(asked).toEqual([`${SITE}/robots.txt`]);
  });

  it('is by one that’s kept elsewhere too, on the website that was asked', async () => {
    for (const at of [`${SITE}/en/robots.txt`, `${WWW}/static/robots.txt`]) {
      const { rules } = rulesOf({
        [`${SITE}/robots.txt`]: answered('User-agent: *\nDisallow: /crew', at),
      });
      const its = await rules.of(SITE);
      expect(its?.there).toBe(SITE);
      expect(its?.mayAsk(`${SITE}/crew`)).toBe(false);
      expect(its?.mayAsk(`${SITE}/careers`)).toBe(true);
    }
  });

  it('is everything where its robots.txt leads to a page, as some hosts lead all they’re asked', async () => {
    const page = '<p>User-agent: *\nDisallow: /crew</p>\nUser-agent: *\nDisallow: /';
    const { rules, asked } = rulesOf({
      [`${SITE}/robots.txt`]: answered(page, `${WWW}/en/`),
      [`${WWW}/robots.txt`]: answered('User-agent: *\nDisallow: /crew'),
    });
    const its = await rules.of(SITE);
    expect(its).toMatchObject({ there: SITE, gap: 0 });
    expect(its?.mayAsk(`${SITE}/crew`)).toBe(true);
    // The website it leads to has its own.
    expect((await rules.of(WWW))?.mayAsk(`${WWW}/crew`)).toBe(false);
    expect(asked).toHaveLength(2);
  });

  it('is everything where it has none, and isn’t known where it doesn’t answer', async () => {
    const failed: Answer = { kind: 'failed', why: 'HTTP 503' };
    const { rules, asked } = rulesOf({ [`${WWW}/robots.txt`]: failed });
    const none = await rules.of(SITE);
    expect(none).toMatchObject({ there: SITE, gap: 0 });
    expect(none?.mayAsk(`${SITE}/crew`)).toBe(true);
    expect(await rules.of(WWW)).toBeUndefined();
    expect(rules.had(WWW)).toBeUndefined();
    expect(asked).toHaveLength(2);
  });
});
