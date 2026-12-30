import { describe, expect, it } from 'vitest';
import type { Answer } from './ask';
import { employersListed, LISTS_ITS_OWN } from './own-lists';

const FOLDER = 'https://s3.amazonaws.com/careerplug-sitemaps/careerplug_com';
const pages = (...addresses: string[]) =>
  `<urlset>${addresses.map((address) => `<url><loc>${address}</loc></url>`).join('')}</urlset>`;
const files = (...names: string[]) =>
  `<sitemapindex>${names.map((name) => `<sitemap><loc>${FOLDER}/${name}</loc></sitemap>`).join('')}</sitemapindex>`;
/** An employer's page as CareerPlug's list has it. */
const account = (host: string, id = 7) =>
  `https://app.careerplug.com/https://${host}/accounts/${String(id)}`;
const JOB = 'https://app.careerplug.com/jobs/65';

/** Reads CareerPlug's list where its files are these, and says which were asked for. */
async function read(on: Record<string, string>, domain = 'careerplug.com') {
  const asked: string[] = [];
  const ask = (address: string, what?: string): Promise<Answer> => {
    asked.push(`${what ?? ''} ${address.replace(`${FOLDER}/`, '')}`);
    const data = on[address.replace(`${FOLDER}/`, '')];
    return Promise.resolve(
      data === undefined ? { kind: 'gone' } : { kind: 'answered', data, from: address },
    );
  };
  return { asked, seen: await employersListed(domain, ask) };
}

describe('employersListed', () => {
  it('reads who’s on a system from its own list, each once, up to the first file with none', async () => {
    const { asked, seen } = await read({
      'sitemap.xml.gz': files('1.gz', '2.gz', '3.gz', '4.gz'),
      '1.gz': pages(account('kelpline.careerplug.org'), account('Northwind.sfagentjobs.com')),
      '2.gz': pages(
        account('kelpline.careerplug.org', 8),
        account('tidewater.careerplug.org'),
        JOB,
      ),
      '3.gz': pages(JOB),
      '4.gz': pages(account('brightwater.careerplug.org')),
    });
    expect(seen).toEqual({
      employers: [],
      sites: ['kelpline.careerplug.com', 'northwind.sfagentjobs.com', 'tidewater.careerplug.com'],
    });
    expect(asked).toEqual(['sitemap.xml.gz', '1.gz', '2.gz', '3.gz'].map((one) => `file ${one}`));
  });

  it('reads one that’s a single file', async () => {
    const { asked, seen } = await read({
      'sitemap.xml.gz': pages(account('kelpline.careerplug.org'), JOB, account('klp.example')),
    });
    // One on another address isn't on a system that's known.
    expect(seen.sites).toEqual(['kelpline.careerplug.com']);
    expect(asked).toEqual(['file sitemap.xml.gz']);
  });

  it('leaves out the accounts that are only for trying things on', async () => {
    const those = ['test-7', 'kelp-test-1-2', 'Test', 'testkelp2', 'kelp-testing'];
    const { seen } = await read({
      'sitemap.xml.gz': pages(
        ...those.map((name) => account(`${name}.careerplug.org`)),
        account('kelplabtestnow-pellmoor.careerplug.org'),
        account('greatest-quay.careerplug.org'),
        account('kelptesters.careerplug.org'),
      ),
    });
    expect(seen.sites).toEqual(
      ['kelplabtestnow-pellmoor', 'greatest-quay', 'kelptesters'].map(
        (name) => `${name}.careerplug.com`,
      ),
    );
  });

  it('fails where its list or a file of it can’t be read, so that it’s asked for again', async () => {
    await expect(read({})).rejects.toThrow(`No list at ${FOLDER}/sitemap.xml.gz`);
    await expect(read({ 'sitemap.xml.gz': files('1.gz') })).rejects.toThrow('No list at');
    await expect(read({ 'sitemap.xml.gz': '<html></html>' })).rejects.toThrow('No list at');
  });

  it('asks each domain that has a list for its own, and no other system', async () => {
    expect(LISTS_ITS_OWN).toEqual([
      'apscareerportal.com',
      'careerplug.com',
      'otrecruit.com',
      'r365hire.com',
    ]);
    for (const domain of LISTS_ITS_OWN) {
      const at = `https://s3.amazonaws.com/careerplug-sitemaps/${domain.replace('.', '_')}/sitemap.xml.gz`;
      await expect(read({}, domain)).rejects.toThrow(`No list at ${at}`);
    }
    expect(await read({}, 'bamboohr.com')).toEqual({
      asked: [],
      seen: { employers: [], sites: [] },
    });
  });
});
