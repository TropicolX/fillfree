import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addLeads, readLeads, webAddress } from './leads';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

describe('what the feeds say of employers', () => {
  it('is kept from one time to the next, each as it was last said', () => {
    expect([...readLeads(folder)]).toEqual([]);
    addLeads(folder, new Map([['workable:harbour', { site: 'https://harbour.example/' }]]));
    addLeads(
      folder,
      new Map([
        ['himalayas:northwind', { logo: 'https://logos.example/1' }],
        ['workable:harbour', { site: 'https://harbours.example/' }],
      ]),
    );
    expect([...readLeads(folder)]).toEqual([
      ['workable:harbour', { site: 'https://harbours.example/' }],
      ['himalayas:northwind', { logo: 'https://logos.example/1' }],
    ]);
  });

  it('leaves no file where they said nothing', () => {
    addLeads(folder, new Map());
    expect(readdirSync(folder)).toEqual([]);
  });
});

describe('webAddress', () => {
  it.each([
    ['https://harbour.example/about', 'https://harbour.example/about'],
    [' http://harbour.example ', 'http://harbour.example/'],
    ['harbour.example', 'https://harbour.example/'],
    ['harbour.xn--p1ai', 'https://harbour.xn--p1ai/'],
    ['www.harbour.example/en', 'https://www.harbour.example/en'],
  ])('reads %s', (said, address) => {
    expect(webAddress(said)).toBe(address);
  });

  it.each([
    [undefined],
    [null],
    [7],
    [''],
    [' '],
    ['n/a'],
    ['none'],
    ['https://'],
    ['https://localhost/'],
    ['mailto:hello@harbour.example'],
    ['hello@harbour.example'],
    ['N.A.'],
    ['Inc.'],
    ['1.5'],
    ['data:image/png;base64,AAAA'],
    ['Harbour Ferries.'],
  ])('reads none in %j', (said) => {
    expect(webAddress(said)).toBeUndefined();
  });
});
