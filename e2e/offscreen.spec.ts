import { expect, test } from './fixtures';

/*
 * The offscreen document reads a posting's markup for the background, in Chrome: its service
 * worker has no HTML parser. Greenhouse's markup comes escaped, and is read as markup still.
 */

/** A made-up posting's markup, as Greenhouse's board gives it: its marks escaped. */
const POSTING = '<h3>How to apply</h3><p>Send us a short note.</p>'
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

test('the offscreen document reads a posting’s markup for the background, which can’t', async ({
  serviceWorker,
}) => {
  const read = await serviceWorker.evaluate(async (markup) => {
    const parser = typeof DOMParser;
    await chrome.offscreen.createDocument({
      url: chrome.runtime.getURL('/offscreen.html'),
      reasons: ['DOM_PARSER'],
      justification: 'A test of the offscreen document.',
    });
    const reply: unknown = await chrome.runtime.sendMessage({
      fillfree: 1,
      type: 'partsOf',
      to: 'offscreen',
      payload: {
        pieces: [
          { markup, escaped: true },
          { markup: '<p>Ferries run all year.</p>', under: ['About us'] },
        ],
      },
    });
    return { parser, reply };
  }, POSTING);

  expect(read).toEqual({
    parser: 'undefined',
    reply: {
      ok: true,
      value: [
        { headings: ['How to apply'], lines: ['Send us a short note.'] },
        { headings: ['About us'], lines: ['Ferries run all year.'] },
      ],
    },
  });
});
