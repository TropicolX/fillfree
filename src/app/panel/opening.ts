import { plan, type Answers, type Step } from '../../engine/plan';
import { broughtUp, fillBroughtUp, stepsLeft, triesList, type FormPage } from '../../engine/run';
import { withKnown } from './answering';
import { cardNow, cardsFor, dealsCards } from './cards';
import type { Desk } from './desk';
import { noteKeptFills } from './kept-fills';
import type { Applying } from './seen';
import { filledOf, withFill } from './start';

/**
 * What's done ahead of the card to come: a question the last answer brought up filled, where it's
 * one fillfree can answer, and a shut list's choices read by opening it on the page.
 */
export function opening(
  desk: Desk,
  searchSchool: (id: string, school: string) => Promise<boolean>,
) {
  /**
   * Fills what an answer brought up in the form shown, where code can answer it: `had` is the form
   * before that answer. It's told as a run's fills are, and an undo takes it out as it does those.
   * What came for the panel meanwhile, as a draft their AI was writing, stays as it came.
   */
  async function fillNew(asked: Applying, answers: Answers, had: readonly Step[]): Promise<void> {
    const form = desk.formIn(asked.tabId, asked.frame);
    const { choices } = form;
    // What a list opened here showed is kept as its card's would be, so it isn't opened again.
    const page: FormPage = {
      ...form,
      ...(choices === undefined
        ? {}
        : {
            choices: async (id) => {
              const showed = await choices(id);
              if (showed.length > 0) desk.known.set(id, showed);
              return showed;
            },
          }),
    };
    const planned = (fields: Parameters<typeof plan>[0]) => plan(withKnown(desk, fields), answers);
    const went: ((shown: Applying) => Applying)[] = [];
    const { filled, fields } = await fillBroughtUp(page, answers, had, {
      read: () => page.read(),
      planned,
      onFilled: (step, value, { other }) => {
        desk.put.push([step.field.id, value]);
        const at = desk.now();
        went.push((shown) => withFill(shown, step, { other, at }));
      },
    });
    const steps = planned(fields);
    const now = desk.seen();
    if (now.is !== 'application') return;
    const shown = went.reduce((so, fill) => fill(so), now);
    desk.show({
      ...shown,
      steps,
      opening: null,
      undoable: desk.put.length > 0,
      run: {
        state: 'filled',
        filled: filledOf(shown.filled, shown),
        total: steps.length,
        yours: stepsLeft(steps).length,
      },
    });
    const kept = filled.map(({ step }) => step);
    await noteKeptFills(desk.records, asked, kept, steps);
  }

  /**
   * Opens a question's list on the page to read its choices, and shuts it: every list on
   * Greenhouse holds none until then. With choices, the question is planned again and its card
   * offers them, unless one of them is what they've saved, which goes in. With none, it's a box
   * that lists only what's typed into it, and its card searches it, where the page can look things
   * up. Where it can't, it's set aside for the page: quietly where fillfree opened it ahead of its
   * card, which the person never saw, and said to be unread where they asked to see its choices
   * (`wanted`). Says whether it dealt with one.
   */
  async function open(id: string, wanted = false): Promise<boolean> {
    const asked = desk.seen();
    const answers = desk.held;
    if (asked.is !== 'application' || desk.busy() || answers === undefined || desk.known.has(id)) {
      return false;
    }
    if (!dealsCards(asked)) return false;
    const step = asked.steps.find((each) => each.field.id === id);
    if (step === undefined) return false;
    const form = desk.formIn(asked.tabId, asked.frame);
    desk.began = true;
    return desk.alone(async () => {
      desk.show({ ...asked, opening: id });
      const choices = (await form.choices?.(id)) ?? [];
      desk.known.set(id, choices);
      const fields = asked.steps.map(({ field }) => field);
      const opened = plan([{ ...step.field, options: [...choices] }], answers, fields)[0] ?? step;
      // One of its choices, that is: words from the profile were tried in it already.
      if (opened.by === 'code' && !triesList(opened)) {
        await fillNew(
          asked,
          answers,
          asked.steps.filter((each) => each !== step),
        );
        return;
      }
      const offers = cardsFor([opened]).some(({ ask }) => ask.with !== 'opening');
      const typed = !offers && form.lookUp !== undefined;
      desk.show({
        ...asked,
        steps: offers
          ? asked.steps.map((each) => (each.field.id === id ? opened : each))
          : asked.steps,
        typed: typed ? [...asked.typed, id] : asked.typed,
        aside: offers || typed ? asked.aside : [...asked.aside, id],
        // What was said of a question before stays until the person answers or skips.
        said: offers || typed || !wanted ? asked.said : { id, what: 'unread' },
        opening: null,
      });
    });
  }

  /**
   * Once the person has started something here, opens the list the card to come asks of, and
   * the next one's if that gave nothing, so each card arrives with its choices. A list of schools
   * that didn't have theirs is searched for the ones it could be. After an answer, given the form
   * as it was before it (`had`), what that brought up is filled first, where fillfree can.
   */
  async function settle(had?: readonly Step[]): Promise<void> {
    const asked = desk.seen();
    const answers = desk.held;
    if (had !== undefined && asked.is === 'application' && answers !== undefined && !desk.busy()) {
      const [first] = broughtUp(asked.steps, had, answers);
      if (first !== undefined) {
        const stands = await desk.alone(async () => {
          // No card meanwhile: a press on one would find the page busy, and be lost.
          desk.show({ ...asked, opening: first.field.id });
          await fillNew(asked, answers, had);
        });
        if (!stands) return;
      }
    }
    for (;;) {
      const seen = desk.seen();
      if (!desk.began || seen.is !== 'application' || desk.busy()) return;
      const { steps, aside, resumeKept, typed, held } = seen;
      const next = dealsCards(seen)
        ? cardNow(steps, aside, {
            resumeKept,
            typed,
            ...(held === undefined ? {} : { only: held }),
          })
        : undefined;
      if (next?.ask.with === 'search' && next.ask.school !== undefined) {
        if (seen.found?.id !== next.id) await searchSchool(next.id, next.ask.school);
        return;
      }
      if (next?.ask.with !== 'opening' || !(await open(next.id))) return;
    }
  }

  return { open, settle };
}
