import { describe, expect, it } from 'vitest';
import { runTask } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { writeTask, type Answering } from '../../writing/write';
import { field, panel, settled, TITLE } from './application-world';

/*
 * SPEC 4.14's privacy box, proved on what's sent: "Each draft sends the model only the few
 * entries it needs, never the whole bank. 'Keep private' entries are never sent to any model.
 * Other people's names become 'a client' or 'my manager', and sensitive figures are made general,
 * unless the person says otherwise." The side panel drafts two questions from a made-up deckhand's
 * bank, and each draft it asks for is sent through the real writing request, read as sent.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const LED = 'Tell us about a time you took the lead.';

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
  field('e6', LED, { kind: 'longText', required: true }),
];

const entry = (id: string, fields: Record<string, unknown>) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    where: { kind: 'job', name: 'Harbour Ferries' },
    ...fields,
  });

/** People in it, one the person said who they are, and a sum: none of it allowed as told. */
const DISPUTE = entry('dispute', {
  label: 'Kept the night crossing',
  words:
    'My manager, Priya Shah, wanted to cut the night crossing. I disagreed and sailed it with ' +
    'Kemi, and we saved £30k on fuel that winter.',
  people: [{ name: 'Kemi', as: 'a colleague' }],
  questionKinds: ['a-time-when', 'disagreement'],
});

/** Kept private: on the same theme, and never to be sent. */
const SECRET = entry('secret', {
  label: 'Fell out over the rota',
  words: 'The skipper and I fell out over the rota at Pier Cafe, and I nearly quit.',
  private: true,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** A name the person keeps, and sums they send as told. */
const REFIT = entry('refit', {
  label: 'Led the winter refit',
  words: 'I led the winter refit once Femi Bello said we could, and we raised £12k for new radios.',
  people: [{ name: 'Femi Bello', as: 'Femi Bello' }],
  exactFigures: true,
  questionKinds: ['a-time-when', 'lead'],
});

/** What a writing request sends for a draft, as a provider receives it. */
async function sent(answering: Answering): Promise<string> {
  const provider = scriptedProvider([{ value: { parts: ['A draft.'] } }]);
  await runTask(writeTask(answering), {
    connected: [provider],
    log: { record: () => Promise.resolve() },
    retry: { sleep: () => Promise.resolve(), random: () => 0 },
  });
  return JSON.stringify(provider.requests);
}

describe('what each draft sends', () => {
  it('is the one entry it needs, never a private one, and names and sums only as allowed', async () => {
    const form = FORM();
    const made = panel(form);
    made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: form };
    made.world.bank = [DISPUTE, SECRET, REFIT];
    made.world.hasAi = true;
    made.app.start();
    await settled();
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e6');

    // One entry a draft, the one that answers it: never the bank, never the private story.
    const asked = made.world.writings.map(({ answering }) => answering);
    expect(asked.map(({ question, entry: { id } }) => [question, id])).toEqual([
      [DISAGREED, 'dispute'],
      [LED, 'refit'],
    ]);
    const [disputed = '', refitted = ''] = await Promise.all(asked.map(sent));
    for (const request of [disputed, refitted]) {
      expect(request).not.toMatch(/fell out|Pier Cafe|nearly quit/);
    }
    expect(disputed).not.toMatch(/refit|radios/);
    expect(refitted).not.toMatch(/night crossing|fuel/);

    // Other people by who they are, and the sum by how big, where nothing allowed otherwise.
    expect(disputed).not.toMatch(/Priya|Shah|Kemi|£30k|30k/);
    expect(disputed).toContain('My manager wanted to cut the night crossing.');
    expect(disputed).toContain('sailed it with a colleague');
    expect(disputed).toContain('[a sum in the tens of thousands of pounds]');

    // A name the person keeps, and sums they send as told, go as they are.
    expect(refitted).toContain('once Femi Bello said we could, and we raised £12k');
  });
});
