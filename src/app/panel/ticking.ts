import { plan, type Step } from '../../engine/plan';
import { stepsLeft } from '../../engine/run';
import type { FieldOption } from '../../page/snapshot/fields';
import type { Filled } from '../onboarding/narrate';
import { withKnown } from './answering';
import { dealsCards } from './cards';
import type { Desk } from './desk';
import { askedBy } from './run-words';
import { filledOf } from './start';

/** The kinds of field answered with a tick: a box, a switch, or a group of boxes. */
const TICKED = new Set(['checkbox', 'switch', 'checkboxes']);

/**
 * A box ticked at the person's press on its card: a consent, a switch, or the boxes they chose
 * of a "tick all that apply" group. And unticked, where a tick is the answer gone back to.
 * `settle` is what's done after, given the form as it was before, so the card to come has what it
 * asks with.
 */
export function ticking(desk: Desk, settle: (had: readonly Step[]) => Promise<void>) {
  /**
   * Ticks a card's box on the page, or the boxes named of its group, then reads the form again.
   * A tick the page doesn't take is said, and its question set aside for the page. Nothing is
   * kept of a tick for the next form: agreeing to one employer's terms isn't agreeing to
   * another's.
   */
  async function tick(id: string, boxes?: readonly FieldOption[]): Promise<void> {
    const asked = desk.seen();
    const answers = desk.held;
    if (asked.is !== 'application' || desk.busy() || answers === undefined) return;
    if (!dealsCards(asked)) return;
    const step = asked.steps.find((each) => each.field.id === id);
    const form = desk.formIn(asked.tabId, asked.frame);
    const { tick: press } = form;
    if (step === undefined || press === undefined) return;
    desk.began = true;
    const stands = await desk.alone(async () => {
      const result = await press(id, boxes);
      const steps = plan(withKnown(desk, await form.read()), answers);
      const total = steps.length;
      desk.total = total;
      const took = result.done && !stepsLeft(steps).some((each) => each.field.id === id);
      if (result.done && took) desk.answered = [...desk.answered, { step, was: result.value }];
      const told: Filled = {
        topic: step.topic,
        from: 'person',
        asked: askedBy(step.field),
        ticked: true,
        at: desk.now(),
      };
      const filled: readonly Filled[] = took ? [...asked.filled, told] : asked.filled;
      desk.show({
        ...asked,
        steps,
        filled,
        changeable: desk.answered.length > 0,
        aside: took ? asked.aside : [...asked.aside, id],
        said: took ? null : { id, what: 'refused' },
        run: {
          state: 'filled',
          filled: filledOf(filled, asked),
          total,
          yours: stepsLeft(steps).length,
        },
      });
    });
    if (stands) await settle(asked.steps);
  }

  /**
   * Takes back the tick being gone back to ("Change my last answer"): unticked on the page as a
   * person unticks it, where it's still as fillfree left it. Its question is then asked afresh,
   * the answer before it is the last again, and the log no longer tells of it. Where the box
   * is still ticked after, that's said, to be changed on the page.
   */
  async function untick(): Promise<void> {
    const asked = desk.seen();
    const answers = desk.held;
    if (asked.is !== 'application' || desk.busy() || answers === undefined) return;
    const back = asked.changing;
    const form = desk.formIn(asked.tabId, asked.frame);
    const { empty } = form;
    if (back === null || empty === undefined || !TICKED.has(back.step.field.kind)) return;
    const { id } = back.step.field;
    const stands = await desk.alone(async () => {
      await empty(id, back.was);
      const steps = plan(withKnown(desk, await form.read()), answers);
      const total = steps.length;
      desk.total = total;
      // Asked again, however it came to be: unticked just now, or by the person on the page.
      const out = stepsLeft(steps).some((each) => each.field.id === id);
      if (out) desk.answered = desk.answered.slice(0, -1);
      const told = asked.filled.findLastIndex(
        (each) => each.from === 'person' && each.asked === askedBy(back.step.field),
      );
      const filled = out && told !== -1 ? asked.filled.toSpliced(told, 1) : asked.filled;
      desk.show({
        ...asked,
        steps,
        filled,
        changing: null,
        changeable: desk.answered.length > 0,
        said: out ? null : { id, what: 'unchanged' },
        run: {
          state: 'filled',
          filled: filledOf(filled, asked),
          total,
          yours: stepsLeft(steps).length,
        },
      });
    });
    if (stands) await settle(asked.steps);
  }

  return { tick, untick };
}
