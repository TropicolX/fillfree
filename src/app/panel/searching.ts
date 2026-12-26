import type { FormPage } from '../../engine/run';
import { nearSchools, nearSearches, OTHER_SEARCHES, otherAmong } from '../../engine/schools';
import { MOST_SEARCHED } from '../../page/contract';
import type { FieldOption } from '../../page/snapshot/fields';
import { askFor, dealsCards } from './cards';
import type { Desk } from './desk';

const optionOf = (label: string): FieldOption => ({ label, value: label, chosen: false });

/**
 * The schools a list has that could be theirs, and its choice for one it doesn't have, last: "Other"
 * is only shown once it's searched for. A list that can't be typed into shows all it has.
 */
async function schoolsNear(form: FormPage, id: string, school: string): Promise<FieldOption[]> {
  const look = async (words: string) =>
    ((await form.lookUp?.(id, words)) ?? []).map(({ label }) => label);
  const shown: string[] = [];
  for (const words of nearSearches(school)) shown.push(...(await look(words)));
  let other = otherAmong(shown) === undefined ? undefined : shown[otherAmong(shown) ?? -1];
  for (const words of OTHER_SEARCHES) {
    if (other !== undefined) break;
    const found = await look(words);
    const at = otherAmong(found);
    other = at === undefined ? undefined : found[at];
  }
  return [...nearSchools(shown, school), ...(other === undefined ? [] : [other])].map(optionOf);
}

/** Searching a box that lists only what's typed into it, for the person's words or their school. */
export function searching(desk: Desk) {
  /**
   * Reads what a box that lists only what's typed into it offers for the person's words, at their
   * press on its card: the page's script types them into the form's own box, reads its list, and
   * takes them out again, so nothing is filled (`lookUp`). What it found is shown on the card, to
   * pick from, and the pick goes in by the same words (`answer`).
   */
  async function search(id: string, words: string): Promise<void> {
    const asked = desk.seen();
    if (asked.is !== 'application' || desk.busy() || desk.held === undefined) return;
    if (!dealsCards(asked)) return;
    const searched = words.trim();
    const { lookUp } = desk.formIn(asked.tabId, asked.frame);
    // Only a box that lists what's typed into it, with nothing in it and no choices of its own.
    const step = asked.steps.find((each) => each.field.id === id);
    const ask = step === undefined ? undefined : askFor(step, asked.typed.includes(id));
    // Words the page's script would refuse aren't sent: refused there, the message would throw,
    // and the panel would take it for the page going and look afresh.
    const sendable = searched !== '' && searched.length <= MOST_SEARCHED;
    if (ask?.with !== 'search' || lookUp === undefined || !sendable) return;
    desk.began = true;
    // A list of schools' "Other" stays with whatever they search it for.
    const before = asked.found?.id === id ? asked.found.options : [];
    const at = ask.school === undefined ? undefined : otherAmong(before.map(({ label }) => label));
    const other = at === undefined ? undefined : before[at];
    await desk.alone(async () => {
      const found = await lookUp(id, searched);
      const rest = found.filter(({ label }) => label !== other?.label);
      const options = [...rest, ...(other === undefined ? [] : [other])];
      desk.show({ ...asked, found: { id, words: searched, options }, said: null });
    });
  }

  /**
   * Searches a list of schools for the ones that could be theirs, ahead of its card, so the card
   * arrives with them. Says whether it did.
   */
  async function searchSchool(id: string, school: string): Promise<boolean> {
    const asked = desk.seen();
    if (asked.is !== 'application' || desk.busy()) return false;
    const form = desk.formIn(asked.tabId, asked.frame);
    if (form.lookUp === undefined) return false;
    desk.began = true;
    return desk.alone(async () => {
      desk.show({ ...asked, opening: id });
      const options = await schoolsNear(form, id, school);
      const [words = school] = nearSearches(school);
      desk.show({ ...asked, found: { id, words, options }, opening: null });
    });
  }

  return { search, searchSchool };
}
