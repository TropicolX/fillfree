import { markedIn } from '../../companies/here';
import { leftoverOf } from '../../companies/leftover';
import { holdsValue } from '../../engine/fit';
import { plan, type Step } from '../../engine/plan';
import { settledRead, stepsLeft, triesList, withFiles } from '../../engine/run';
import { KEPT_FILE_LIMIT, toBase64 } from '../../files/kept-file';
import { logger } from '../../lib/logger';
import { MOST_SEARCHED } from '../../page/contract';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import type { Filled } from '../onboarding/narrate';
import { dealsCards, fitOf, keptUnder } from './cards';
import type { Desk } from './desk';
import { applicationAt } from './drafts';
import { askedBy } from './run-words';
import type { Applying } from './seen';
import { filledRun } from './start';

/** A page's fields, each shut list with the choices opening it showed on this visit. */
export const withKnown = (desk: Desk, fields: readonly Field[]): Field[] =>
  fields.map((field) => {
    const choices = desk.known.get(field.id);
    return choices === undefined || field.options.length > 0 || holdsValue(field)
      ? field
      : { ...field, options: [...choices] };
  });

/**
 * What a choice picked from what a search of its box listed goes in by: that search. A school goes
 * in by its own name, as its card's choices come from more than one search, and each is found by it.
 */
function searchFor(
  { found }: Applying,
  step: Step,
  given: string | FieldOption,
): string | undefined {
  if (found?.id !== step.field.id || typeof given === 'string') return undefined;
  return triesList(step) && step.fit.school === true
    ? given.label.slice(0, MOST_SEARCHED).trim()
    : found.words;
}

/**
 * A card's answer put into the form: the person's choice or words, or a file they chose.
 * `settle` is what's done once an answer is in, given the form as it was before it, so the card to
 * come has what it asks with.
 */
export function answering(desk: Desk, settle: (had: readonly Step[]) => Promise<void>) {
  /**
   * Puts the person's answer to a card into its field (SPEC 2.3's "one for you" cards), once
   * fillfree has done what it can, then reads the form again: an answer can bring up a question
   * that wasn't there, and one answered on the page meanwhile is no longer asked. A field still
   * empty after is set aside, to be answered on the page, and said to have been refused.
   */
  async function answer(id: string, given: string | FieldOption): Promise<void> {
    const asked = desk.seen();
    const answers = desk.held;
    if (asked.is !== 'application' || desk.busy() || answers === undefined) return;
    if (!dealsCards(asked)) return;
    // An answer gone back to is changed: its question as it was asked, over what was answered.
    const back = asked.changing?.step.field.id === id ? asked.changing : null;
    const step = back?.step ?? asked.steps.find((each) => each.field.id === id);
    const fitted =
      step === undefined ? undefined : fitOf(step, given, searchFor(asked, step, given));
    if (step === undefined || fitted === undefined) return;
    // Never words that name another company they're applying to (SPEC 4.14): its card says so,
    // and they don't get this far.
    const { leftover } = asked;
    if (typeof given === 'string' && leftover !== null && leftoverOf(given, leftover).length > 0) {
      return;
    }
    desk.began = true;
    const stands = await desk.alone(async () => {
      const form = desk.formIn(asked.tabId, asked.frame);
      const result = await form.fill(id, fitted, back?.was);
      const steps = plan(withKnown(desk, await form.read()), answers);
      // Whether the answer is in the form now, as the panel goes on to say: a change the page
      // took, or a new answer whose field no longer asks.
      const took =
        result.done && (back !== null || !stepsLeft(steps).some((each) => each.field.id === id));
      // In the form, so kept for the next one that asks the same, as its card said: in the
      // person's own words, a choice by what it's called. Nothing is kept of an answer the
      // panel says was refused, or of a question with no words of its own to keep it under.
      // An answer that can't be kept is still in this form. Kept, it's in its application's
      // record too, and the entry notes that application as one that used it (SPEC 4.14).
      const question = keptUnder(step, asked.steps);
      let unkept = false;
      if (took && question !== undefined) {
        const words = typeof given === 'string' ? given.trim() : given.label;
        // Where it names the company it's for, that's marked, to swap on reuse (SPEC 4.14).
        const company = markedIn(words, answers.company);
        const entry = await desk
          .keepAnswer?.({ question, topic: step.topic, words, company })
          .catch((error: unknown) => {
            logger.error('Panel: a card’s answer wasn’t kept for later forms', error);
            return 'unkept' as const;
          });
        unkept = entry === 'unkept';
        const application = applicationAt(asked.address, asked.title);
        if (entry !== undefined && entry !== 'unkept' && application !== undefined) {
          await desk.records
            ?.keep(application, { question, answer: words }, entry.id)
            .catch((error: unknown) => {
              logger.warn('Panel: a card’s answer wasn’t kept in its application’s record', error);
            });
        }
      }
      if (back !== null) {
        // The same question, answered before: nothing new is counted as filled or told of.
        // Where the page didn't take the change, the field is as it was, and that's said. The
        // form is counted again as it stands, though: another answer can bring up a question
        // that wasn't there, or take one away.
        if (result.done) {
          desk.answered = [...desk.answered.slice(0, -1), { step, was: result.value }];
        }
        desk.show({
          ...asked,
          steps,
          found: null,
          changing: null,
          said: !result.done ? { id, what: 'unchanged' } : unkept ? { id, what: 'unkept' } : null,
          run: filledRun(asked.filled, asked, steps),
        });
      } else {
        if (result.done && took) desk.answered = [...desk.answered, { step, was: result.value }];
        const filled: readonly Filled[] = took
          ? [
              ...asked.filled,
              { topic: step.topic, from: 'person', asked: askedBy(step.field), at: desk.now() },
            ]
          : asked.filled;
        desk.show({
          ...asked,
          steps,
          filled,
          found: null,
          changeable: desk.answered.length > 0,
          aside: took ? asked.aside : [...asked.aside, id],
          said: !took ? { id, what: 'refused' } : unkept ? { id, what: 'unkept' } : null,
          run: filledRun(filled, asked, steps),
        });
      }
    });
    if (stands) await settle(asked.steps);
  }

  /**
   * Puts a file the person chose on a card into the form's own file input, as choosing it there
   * does, then reads the form again. A resume chosen for want of a kept one is kept for the
   * forms to come, as its card says. A file the page doesn't take, or one too big to pass on,
   * is said, and its question set aside for the page.
   */
  async function attach(id: string, file: File): Promise<void> {
    const asked = desk.seen();
    const answers = desk.held;
    if (asked.is !== 'application' || desk.busy() || answers === undefined) return;
    if (!dealsCards(asked)) return;
    const step = asked.steps.find((each) => each.field.id === id);
    const form = desk.formIn(asked.tabId, asked.frame);
    const { attach: put } = form;
    if (step?.by !== 'upload' || put === undefined) return;
    desk.began = true;
    if (file.size > KEPT_FILE_LIMIT) {
      desk.show({ ...asked, aside: [...asked.aside, id], said: { id, what: 'too-big' } });
      await settle(asked.steps);
      return;
    }
    const stands = await desk.alone(async () => {
      const sent = {
        name: file.name.slice(0, 255) || 'file',
        type: file.type.slice(0, 255),
        data: toBase64(new Uint8Array(await file.arrayBuffer())),
      };
      const result = await put(id, sent);
      // A site may read a resume itself and write what it finds into the form a moment later
      // (Lever does), so the form is read once it has stopped changing, as after a run's own
      // attaching: what the site wrote is in the plan, and isn't asked for.
      const read = step.topic === 'resume' ? await settledRead(form, desk.wait) : await form.read();
      const planned = (fields: typeof read) => plan(withKnown(desk, fields), answers);
      const left = planned(read);
      // Nor is the file itself, on a site still sending it off.
      const steps = result.done
        ? await withFiles(
            async () => planned(await form.read()),
            { before: asked.steps, left, given: 1 },
            { wait: desk.wait },
          )
        : left;
      const took = result.done && !stepsLeft(steps).some((each) => each.field.id === id);
      let resumeKept = answers.resume !== undefined;
      let unkept = false;
      if (took && step.topic === 'resume' && answers.resume === undefined) {
        // Kept for the next form, where there's a profile to keep it for. A file that can't be
        // kept is still in this form.
        const { profile } = answers;
        if (profile !== undefined) {
          const kept = await desk.keepResume?.(profile.id, file).then(
            () => true,
            (error: unknown) => {
              logger.error('Panel: a resume attached wasn’t kept for later forms', error);
              return false;
            },
          );
          unkept = kept === false;
        }
        desk.held = { ...answers, resume: sent };
        resumeKept = true;
      }
      const filled: readonly Filled[] = took
        ? [...asked.filled, { topic: step.topic, from: 'file', at: desk.now() }]
        : asked.filled;
      desk.show({
        ...asked,
        steps,
        filled,
        resumeKept,
        aside: took ? asked.aside : [...asked.aside, id],
        said: !took ? { id, what: 'unattached' } : unkept ? { id, what: 'unkept' } : null,
        run: filledRun(filled, asked, steps),
      });
    });
    if (stands) await settle(asked.steps);
  }

  return { answer, attach };
}
