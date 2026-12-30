import { describe, expect, it } from 'vitest';
import type { Answer, Ask } from './ask';
import { KEPT_OUT } from './robots-first';
import { RulesOfPictures, RulesOfWebsites } from './website-rules';

const [SITE, WWW] = ['https://kelpline.example', 'https://www.kelpline.example'];
const answered = (data: string, from?: string): Answer => ({
  ...{ kind: 'answered', data },
  ...(from !== undefined && { from }),
});

/** An asker of websites that answer so, by the address of each one's robots.txt. */
function asker(robots: Record<string, Answer>) {
  const asked: string[] = [];
  const ask: Ask = (address, what, within) => {
    expect([what, within]).toEqual(['file', { once: true }]);
    asked.push(address);
    return Promise.resolve(robots[address] ?? { kind: 'gone' });
  };
  return { ask, asked };
}
/** The rules of websites that answer so. */
function rulesOf(robots: Record<string, Answer>) {
  const { ask, asked } = asker(robots);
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

describe('what a host of pictures lets a program do', () => {
  const RULES = `${SITE}/robots.txt`;
  const picturesOf = (robots: Record<string, Answer>) => {
    const { ask, asked } = asker(robots);
    return { pictures: new RulesOfPictures(ask), asked };
  };
  const shut = { kind: 'failed', why: KEPT_OUT };

  it('is by its robots.txt, asked for once for all that ask meanwhile and later', async () => {
    const { pictures, asked } = picturesOf({
      [RULES]: answered('User-agent: *\nDisallow: /letters/'),
    });
    const both = [`${SITE}/logos/1.png`, `${SITE}/letters/1.png`];
    expect(await Promise.all(both.map((one) => pictures.whyNot(one)))).toEqual([undefined, shut]);
    expect(await pictures.whyNot(`${SITE}/letters/2.png`)).toEqual(shut);
    expect(await pictures.whyNot(`${WWW}/letters/2.png`)).toBeUndefined();
    expect(asked).toEqual([RULES, `${WWW}/robots.txt`]);
  });

  it('is everything where it refuses to say', async () => {
    const { pictures, asked } = picturesOf({ [RULES]: { kind: 'failed', why: 'HTTP 403' } });
    expect(await pictures.whyNot(`${SITE}/1.png`)).toBeUndefined();
    expect(await pictures.whyNot(`${SITE}/2.png`)).toBeUndefined();
    expect(asked).toHaveLength(1);
  });

  it('isn’t known where it doesn’t answer, and is asked for with the next picture', async () => {
    const failed: Answer = { kind: 'failed', why: 'HTTP 503' };
    const robots: Record<string, Answer> = { [RULES]: failed };
    const { pictures } = picturesOf(robots);
    expect(await pictures.whyNot(`${SITE}/1.png`)).toEqual(failed);
    robots[RULES] = answered('User-agent: *\nDisallow: /');
    expect(await pictures.whyNot(`${SITE}/1.png`)).toEqual(shut);
  });
});
