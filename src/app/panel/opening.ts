import { plan } from '../../engine/plan';
import { cardNow, cardsFor, dealsCards } from './cards';
import type { Desk } from './desk';

/** Reading a shut list's choices by opening it on the page, when asked and ahead of its card. */
export function opening(
  desk: Desk,
  searchSchool: (id: string, school: string) => Promise<boolean>,
) {
  /**
   * Opens a question's list on the page to read its choices, and shuts it: every list on
   * Greenhouse holds none until then. With choices, the question is planned again and its card
   * offers them. With none, it's a box that lists only what's typed into it, and its card
   * searches it, where the page can look things up. Where it can't, it's set aside for the
   * page: quietly where fillfree opened it ahead of its card, which the person never saw, and
   * said to be unread where they asked to see its choices (`wanted`). Says whether it dealt
   * with one.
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
      const opened = plan([{ ...step.field, options: [...choices] }], answers)[0] ?? step;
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
   * that didn't have theirs is searched for the ones it could be.
   */
  async function settle(): Promise<void> {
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
