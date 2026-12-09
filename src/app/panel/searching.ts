import { holdsValue } from '../../engine/fit';
import { MOST_SEARCHED } from '../../page/contract';
import type { Desk } from './desk';

/**
 * Reads what a box that lists only what's typed into it offers for the person's words, at their
 * press on its card: the page's script types them into the form's own box, reads its list, and
 * takes them out again, so nothing is filled (`lookUp`). What it found is shown on the card, to
 * pick from, and the pick goes in by the same words (`answer`).
 */
export const searching = (desk: Desk) =>
  async function search(id: string, words: string): Promise<void> {
    const asked = desk.seen();
    if (asked.is !== 'application' || desk.busy() || desk.held === undefined) return;
    if (asked.run.state !== 'filled' && asked.run.state !== 'nothing') return;
    const searched = words.trim();
    const { lookUp } = desk.formIn(asked.tabId, asked.frame);
    // Only a box that lists what's typed into it, with nothing in it and no choices of its own.
    const field = asked.steps.find((each) => each.field.id === id)?.field;
    const box = field?.kind === 'combobox' && field.options.length === 0 && !holdsValue(field);
    // Words the page's script would refuse aren't sent: refused there, the message would throw,
    // and the panel would take it for the page going and look afresh.
    const sendable = searched !== '' && searched.length <= MOST_SEARCHED;
    if (!box || !asked.typed.includes(id) || lookUp === undefined || !sendable) return;
    desk.began = true;
    await desk.alone(async () => {
      const options = await lookUp(id, searched);
      desk.show({ ...asked, found: { id, words: searched, options: [...options] }, said: null });
    });
  };
