import { holdsValue, takesText, type Fit } from '../engine/fit';
import type { Handlers } from '../messaging/protocol';
import type { PageContract } from './contract';
import { fromBase64 } from '../files/kept-file';
import { empty, stillHolds, type EmptyResult } from './fill/empty';
import { putAway, takeOut } from './fill/entries';
import { attach, fill } from './fill/fill';
import { listChoices, lookUp } from './fill/lists';
import { tick } from './fill/tick';
import { addsOf, pressAdd } from './fill/adds';
import { actionsOf, pressAction, scrollPage } from './fill/actions';
import { blockerOf, sentOf } from './fill/handovers';
import { isLinkedIn } from './layer/layer';
import { postingOn } from './posting/read';
import { personOn } from './person/linkedin-person';
import type { Marks } from './layer/marks';
import { fieldsOf } from './read';
import { sectionNamed } from './sites/entries';
import { snapshotOf, type Field } from './snapshot/fields';
import { shownFile, staysBeside } from './snapshot/files';
import type { ElementIds } from './snapshot/ids';

/**
 * Whether a field, as it stands now, can take what was fitted to it: words where words are
 * typed, or an option that is one of its own. So a fill can only ever type into the field it
 * names or press one of that field's choices, whatever it was asked: never another element.
 */
function takes(field: Field, fitted: Fit): boolean {
  if (fitted.kind === 'text') return takesText(field);
  if (fitted.kind === 'tick') return field.kind === 'checkbox' || field.kind === 'switch';
  // A group's boxes, each one of its own by the element it was read from.
  if (fitted.kind === 'ticks') {
    return (
      field.kind === 'checkboxes' &&
      fitted.options.every(({ id }) => field.options.some((option) => option.id === id))
    );
  }
  // A custom list's choices aren't on the page until it's opened: the fill opens it, and
  // presses only an option of that list that says the choice's words.
  if (field.kind === 'combobox' && field.options.length === 0) return true;
  const { id, value } = fitted.option;
  return field.options.some((option) =>
    id === undefined ? option.id === undefined && option.value === value : option.id === id,
  );
}

const GONE: EmptyResult = { done: false, why: 'gone' };

/**
 * What fillfree's script on a job site does when one of fillfree's own pages asks (SPEC 2.6: it
 * only reads the page, and fills the fields it's asked to). A fill is checked against the page as
 * it is at that moment, not as it was when the plan was made: a question that has gone, or that
 * no longer has the choice it was planned, is left alone, and so is one that holds something by
 * now, since the person may have typed in it meanwhile and nothing of theirs is ever replaced. A
 * custom list that holds no options until it's opened can be opened to read them, in a run. A
 * box is ticked only when asked by name, at the person's own press.
 * `frame` is the name this frame's script answers under, said with what it reads, and `onRead`
 * hears each read, with when the panel's ask began. `marks` are the page's rings, which "Show me"
 * brings a field into view with; with none, nothing is shown.
 */
export function pageHandlers(
  page: Document,
  ids: ElementIds,
  frame: string,
  onRead: (fields: readonly Field[], at?: number) => void = () => undefined,
  marks?: Pick<Marks, 'bring'>,
): Handlers<typeof PageContract> {
  return {
    readPage: ({ at }) => {
      const fields = fieldsOf(page, ids);
      onRead(fields, at);
      return { frame, title: page.title, fields, address: page.location.href };
    },
    fillField: ({ id, fit, over }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      if (field === undefined || !takes(field, fit)) return { done: false, why: 'gone' };
      if (field.locked) return { done: false, why: 'locked' };
      // Nothing of the person's is ever replaced. What fillfree put in itself may be, where the
      // field still holds exactly that: the person changing an answer they gave on a card.
      const ours = over !== undefined && stillHolds(field, over, ids);
      if (holdsValue(field) && !ours) return { done: false, why: 'filled' };
      // Words typed into a list that looks them up are cleared again when nothing comes back
      // for them. Over an answer already there, that would leave the field empty and the
      // answer lost, so such a list isn't changed this way yet.
      if (ours && holdsValue(field) && field.kind === 'combobox' && fit.kind === 'text') {
        return { done: false, why: 'not-yet' };
      }
      // A lone box, or a group's named boxes, is ticked as a card ticks them, and nothing of the
      // person's is unticked.
      if (fit.kind === 'tick') return tick(field, undefined, ids);
      if (fit.kind === 'ticks') return tick(field, fit.options, ids);
      return fill(field, fit, ids);
    },
    tickBoxes: ({ id, boxes }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      // A lone box is ticked itself; a group's boxes are named, each one of its own by the
      // element it was read from. Never another element, whatever was asked.
      const lone = field?.kind === 'checkbox' || field?.kind === 'switch';
      const own =
        field?.kind === 'checkboxes' &&
        boxes?.every(({ id: box }) => field.options.some((option) => option.id === box)) === true;
      if (field === undefined || (boxes === undefined ? !lone : !own)) {
        return { done: false, why: 'gone' };
      }
      if (field.locked) return { done: false, why: 'locked' };
      // A tick the person made there already is theirs: nothing is added to it.
      if (holdsValue(field)) return { done: false, why: 'filled' };
      return tick(field, boxes, ids);
    },
    attachFile: ({ id, file }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      if (field?.kind !== 'file') return { done: false, why: 'gone' };
      if (field.locked) return { done: false, why: 'locked' };
      // A file the person chose there already is theirs: it's never replaced.
      if (holdsValue(field)) return { done: false, why: 'filled' };
      const { name, type, data } = file;
      return attach(field, new File([fromBase64(data)], name, { type }), ids);
    },
    emptyField: async ({ id, was }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      const result = field === undefined ? GONE : await empty(field, was, ids);
      if (!result.done && result.why !== 'gone' && result.why !== 'changed') return result;
      // A site may hold a file apart from its input, and shows it by its name: one it goes on
      // holding once the input is emptied, or one it took out of there, whose input may be gone.
      const file = result.done ? await staysBeside(ids.elementOf(id), was) : shownFile(page, was);
      return file === undefined ? result : { done: false, why: 'not-yet', at: ids.idOf(file) };
    },
    lookUp: async ({ id, words }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      // Only a box that lists what's typed into it, and only one with nothing in it: words are
      // never typed over anything the person has put there.
      if (field?.kind !== 'combobox' || field.locked || holdsValue(field)) return { options: [] };
      return { options: await lookUp(field, words, ids) };
    },
    readAdds: () => ({ adds: addsOf(page, ids) }),
    pressAdd: ({ id }) => pressAdd(page, id, ids),
    putAway: ({ id }) => putAway(ids.elementOf(id)),
    takeOut: ({ section, line }) => takeOut(sectionNamed(page, section), line, ids),
    // The agent never works on LinkedIn (SPEC 2.4): its buttons aren't read for it there either.
    readActions: () => ({
      actions: isLinkedIn(page.location.hostname) ? [] : actionsOf(page, ids),
    }),
    pressAction: ({ id }) => pressAction(page, id, ids),
    scrollPage: ({ direction }) => ({ done: scrollPage(page, direction) }),
    showField: ({ id }) => ({ shown: marks?.bring(id) ?? false }),
    readBlocker: () => {
      const blocker = blockerOf(page);
      return blocker === undefined ? {} : { blocker };
    },
    readSent: () => ({ sent: sentOf(page) }),
    readPosting: () => postingOn(page),
    readPerson: () => personOn(page),
    readChoices: async ({ id }) => {
      const field = snapshotOf(page, ids).find((each) => each.id === id);
      if (field === undefined) return { options: [] };
      // Only an empty custom list is opened to see its choices: one that holds something is
      // left as it is, and any other field already says what it offers.
      const closedList = field.kind === 'combobox' && field.options.length === 0 && !field.locked;
      if (!closedList || holdsValue(field)) return { options: field.options };
      return { options: await listChoices(field, ids) };
    },
  };
}
