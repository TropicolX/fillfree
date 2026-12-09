import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { KEPT_FILE_LIMIT } from '../../files/kept-file';
import type { Field } from '../../page/snapshot/fields';
import { AT, PERSON, application, field, opened, settled } from './application-world';
import { cardNow } from './cards';

/* The side panel taking a file on a card, and putting it into the form's own file input. */

const RESUME = 'Resume';
const LETTER = 'Cover letter';
const pdf = (name: string, bytes = 8) =>
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });

/** A form the profile fills one field of, that asks for a resume and a cover letter. */
const WITH_FILES = (): Field[] => [
  field('e1', 'First name'),
  field('e2', RESUME, { kind: 'file', value: [] }),
  field('e3', LETTER, { kind: 'file', value: [] }),
];

type Made = Awaited<ReturnType<typeof opened>>;

/**
 * Attaches a file through the panel, letting each wait it asks for pass at once: after a resume
 * goes in, the panel reads the form until it has stopped changing.
 */
async function attach(app: Made['app'], world: Made['world'], id: string, file: File) {
  const attaching = { over: false };
  const attached = app.attach(id, file).then(() => {
    attaching.over = true;
  });
  while (!attaching.over) {
    await settled();
    for (const pass of world.waiting.splice(0)) pass();
  }
  await attached;
}

/** The panel once a run has done what it can, for a person fillfree has no resume file of. */
async function filled(answers: Answers = PERSON) {
  const made = await opened(WITH_FILES(), answers);
  await made.app.fill();
  return made;
}

const card = (app: Made['app']) => {
  const { steps, aside, resumeKept } = application(app.seen());
  return cardNow(steps, aside, { resumeKept });
};

describe('a file chosen on a card in the side panel', () => {
  it('asks for the resume where fillfree has no file of it, and says it will keep the one chosen', async () => {
    const { app } = await filled();

    expect(card(app)).toMatchObject({ question: RESUME, ask: { with: 'file' } });
    expect(card(app)?.why).toContain('fillfree keeps it for the next form too');
  });

  it('knows whether fillfree has the resume’s own file', async () => {
    const without = await filled();
    const kept = { name: 'kept.pdf', type: 'application/pdf', data: 'AAAA' };
    const withOne = await opened(WITH_FILES(), { ...PERSON, resume: kept });

    expect(application(without.app.seen()).resumeKept).toBe(false);
    expect(application(withOne.app.seen()).resumeKept).toBe(true);
  });

  it('puts the resume into the form, says so in the log, and keeps it for the profile', async () => {
    const { app, world, fields } = await filled();

    await attach(app, world, 'e2', pdf('linnea-haverkamp.pdf'));

    expect(world.attached).toEqual([['e2', 'linnea-haverkamp.pdf']]);
    expect(fields.find(({ id }) => id === 'e2')?.value).toEqual(['linnea-haverkamp.pdf']);
    expect(world.kept).toEqual([['p1', 'linnea-haverkamp.pdf']]);
    const seen = application(app.seen());
    expect(seen).toMatchObject({ resumeKept: true, said: null, aside: [] });
    expect(seen.filled.at(-1)).toEqual({ topic: 'resume', from: 'file', at: AT });
    expect(seen.run).toEqual({ state: 'filled', filled: 2, total: 3, yours: 1 });
    // The cover letter's card comes next, with nothing to say of keeping.
    expect(card(app)).toMatchObject({ question: LETTER, why: '' });
  });

  it('plans the form once the site has stopped writing to it: what the site read from the resume isn’t asked for', async () => {
    // As Lever does: it reads the file itself and writes what it finds, a moment after.
    const made = await opened(
      [
        field('e2', RESUME, { kind: 'file', value: [] }),
        field('e4', 'Phone', { kind: 'tel' }),
        field('e5', 'Current company'),
      ],
      PERSON,
    );
    made.world.siteWrites = { e4: '+46 70 000 00 00' };

    await attach(made.app, made.world, 'e2', pdf('linnea-haverkamp.pdf'));

    // Read until two reads running held the same, 400 ms apart; the phone the site wrote is in.
    expect(made.world.waited).toEqual([400, 400]);
    const { steps, run } = application(made.app.seen());
    expect(steps.find(({ field: each }) => each.id === 'e4')).toMatchObject({ by: 'nobody' });
    expect(run).toMatchObject({ yours: 1 });
  });

  it('puts a cover letter in and keeps nothing: only the resume is kept', async () => {
    const { app, world } = await filled();
    app.skip('e2');

    await attach(app, world, 'e3', pdf('letter.pdf'));

    expect(world.attached).toEqual([['e3', 'letter.pdf']]);
    expect(world.kept).toEqual([]);
    expect(application(app.seen()).filled.at(-1)).toMatchObject({
      topic: 'cover-letter',
      from: 'file',
    });
  });

  it('keeps nothing where a resume is kept already: the one chosen here is for this form', async () => {
    // The page refuses the kept one in the run, so the resume's card is still there.
    const kept = { name: 'kept.docx', type: 'application/msword', data: 'AAAA' };
    const made = await opened(WITH_FILES(), { ...PERSON, resume: kept });
    made.world.refuses = ['e2'];
    await made.app.fill();
    made.world.refuses = [];
    expect(card(made.app)).toMatchObject({ question: RESUME, why: '' });

    await attach(made.app, made.world, 'e2', pdf('for-this-form.pdf'));

    expect(made.world.attached).toEqual([['e2', 'for-this-form.pdf']]);
    expect(made.world.kept).toEqual([]);
  });

  it('says so when the page doesn’t take the file, and sets its question aside', async () => {
    const { app, world } = await filled();
    world.refuses = ['e2'];

    await attach(app, world, 'e2', pdf('linnea-haverkamp.pdf'));

    expect(application(app.seen())).toMatchObject({
      aside: ['e2'],
      said: { id: 'e2', what: 'unattached' },
      resumeKept: false,
    });
    expect(world.kept).toEqual([]);
  });

  it('passes on no file past the size fillfree keeps, and says it’s too big', async () => {
    const { app, world } = await filled();
    const huge = pdf('scan.pdf');
    Object.defineProperty(huge, 'size', { value: KEPT_FILE_LIMIT + 1 });

    await attach(app, world, 'e2', huge);

    expect(world.attached).toEqual([]);
    expect(application(app.seen())).toMatchObject({
      aside: ['e2'],
      said: { id: 'e2', what: 'too-big' },
    });
  });

  it('takes no file before a run has done what it can, or for a question that isn’t a file’s', async () => {
    const made = await opened(WITH_FILES());

    await attach(made.app, made.world, 'e2', pdf('early.pdf'));
    await made.app.fill();
    await attach(made.app, made.world, 'e1', pdf('wrong-place.pdf'));

    expect(made.world.attached).toEqual([]);
  });

  it('when the page goes from under it, looks at what’s there now', async () => {
    const { app, world } = await filled();
    world.gone = true;
    world.beside = { is: 'elsewhere' };

    await attach(app, world, 'e2', pdf('linnea-haverkamp.pdf'));

    expect(app.seen()).toEqual({ is: 'elsewhere' });
    expect(world.kept).toEqual([]);
  });
});
