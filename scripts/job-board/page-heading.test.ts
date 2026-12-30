import { describe, expect, it } from 'vitest';
import { headingsOn, saidIn, saysSo, seenOf } from './page-heading';

const on = (path: string, page: string) => {
  const said = saidIn(`https://kelpline.example/${path}`);
  return headingsOn(seenOf(page)).find(({ says }) => saysSo(says, said))?.says;
};

describe('the heading that says what a page’s address says', () => {
  it.each([
    ['jobs/night-pilot', '<h1>Night Pilot (m/f/d)</h1>', 'Night Pilot (m/f/d)'],
    ['jobs/night-pilot-ystad', '<h1>Night Pilot</h1>', 'Night Pilot'],
    ['jobs/Night_Pilot_R2011.html', '<h1>Night Pilot</h1>', 'Night Pilot'],
    ['jobs/purser.html', '<h1>Purser</h1>', 'Purser'],
    ['jobs/104233/night-pilot/', '<h1>Night Pilot</h1>', 'Night Pilot'],
    ['jobs/night-pilot/104233', '<h1>Night Pilot</h1>', 'Night Pilot'],
    ['stellen/k%C3%B6chin', '<h1>Köchin</h1>', 'Köchin'],
    ['stellen/koechin-100%', '<h1>Koechin</h1>', 'Koechin'],
    ['stellen/kuechenhilfe', '<h1>Küchenhilfe (m/w/d)</h1>', 'Küchenhilfe (m/w/d)'],
    ['stellen/uebersetzer', '<h1>Übersetzer</h1>', 'Übersetzer'],
    ['stellen/kuchenhilfe', '<h1>Ku\u0308chenhilfe</h1>', 'Ku\u0308chenhilfe'],
    ['stellen/kuechenhilfe', '<h1>Ku\u0308chenhilfe</h1>', 'Ku\u0308chenhilfe'],
    ['jobb/baatfoerer', '<h1>Båtfører</h1>', 'Båtfører'],
  ])('is found at %s', (path, page, heading) => {
    expect(on(path, page)).toBe(heading);
  });

  it('is one of the largest two, the first that says so, without its tags', () => {
    expect(
      on(
        'jobs/night-pilot',
        `<h1><a href="/">Kelpline</a></h1><h3>Night Pilot, a story</h3>
        <h2 class="title">\n<span>Night</span> <b>Pilot</b> &amp; Purser</h2><h2>Night Pilot</h2>`,
      ),
    ).toBe('Night Pilot & Purser');
  });

  it('isn’t one that says less, nor one that nobody sees', () => {
    expect(on('jobs/night-pilot', '<h1>Pilot</h1>')).toBeUndefined();
    expect(on('jobs/104233', '<h1>Night Pilot</h1>')).toBeUndefined();
    expect(on('jobs/104233', '<h1>Night Pilot</h1><h2>Other jobs</h2>')).toBeUndefined();
    expect(on('open-positions/en/104233', '<h1>Open positions</h1>')).toBeUndefined();
    expect(on('', '<h1>Night Pilot</h1>')).toBeUndefined();
    expect(on('104233', '<h1>Night Pilot 104233</h1>')).toBeUndefined();
    for (const [before, after] of [
      ['<script>const page = "', '"</script>'],
      ['<!-- ', ' -->'],
      ['<template>', '</template>'],
      ['<style>.a::after{content:"', '"}</style>'],
      ['<noscript>', ''],
    ]) {
      const hidden = `${before ?? ''}<h1>Night Pilot</h1>${after ?? ''}`;
      expect(on('jobs/night-pilot', hidden)).toBeUndefined();
    }
  });

  it('is read to the next one where it never closes, and isn’t a whole text', () => {
    expect(on('jobs/night-pilot', '<h1>Night Pilot<h2>What you’ll do</h2>')).toBe('Night Pilot');
    expect(on('jobs/night-pilot', `<h1>Night Pilot ${'in Ystad '.repeat(30)}`)).toBeUndefined();
  });

  it('is looked for in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<h1>', '<h1 ', '<!--', '<script>', '<']) {
      expect(on('jobs/night-pilot', broken.repeat(200_000))).toBeUndefined();
    }
    expect(performance.now() - began).toBeLessThan(2000);
  });
});
