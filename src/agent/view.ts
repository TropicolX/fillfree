import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import { holdsValue } from '../engine/fit';
import type { Field } from '../page/snapshot/fields';
import type { AgentElement } from './action';

/** The most of any one label, value or choice the model is shown, and the most choices a list shows. */
const LONGEST = 200;
const MOST_CHOICES = 30;

/** What a box holds, as the model is shown it. */
const TICKED = 'ticked';
export const NOT_TICKED = 'not ticked';

/** Words as one line: page text can hold line breaks, and the view is a line an element. */
export const oneLine = (words: string) => words.replace(/\s+/g, ' ').trim();

/** Words as the model is shown them: on one line, cut short with "…", and quoted as JSON. */
export const shownAs = (words: string) => {
  const line = oneLine(words);
  return line.length > LONGEST ? `${line.slice(0, LONGEST - 1)}…` : line;
};

/**
 * What a field holds, in words: nothing where the plan has it as holding nothing (`holdsValue`),
 * as a list still on its "Select…" does, whose words only ask for a choice.
 */
function heldBy(field: Field): string {
  if (typeof field.value === 'boolean') return field.value ? TICKED : NOT_TICKED;
  if (!holdsValue(field)) return '';
  return Array.isArray(field.value) ? field.value.join(', ') : field.value;
}

/** A field the page reader read, as the model sees it: its question with its group's, if any. */
export function elementOf(field: Field): AgentElement {
  const value = heldBy(field);
  const label = field.group === '' ? field.label : `${field.group}: ${field.label}`;
  return {
    id: field.id,
    role: field.kind,
    label,
    ...(value === '' ? {} : { value }),
    ...(field.options.length === 0
      ? {}
      : { options: field.options.map(({ label: each }) => each) }),
    ...(field.locked ? { locked: true } : {}),
    ...(field.required ? { required: true } : {}),
    ...(field.apart === true ? { apart: true } : {}),
  };
}

/**
 * The lines written for an AI in the page's words as `pageView` shows them to the model: each
 * element's label and the choices it lists, none of an assessment's (SPEC 2.4). Each is found in
 * its own words, without the view's IDs and quotes, to be shown to the person as the page has it.
 */
export function plantedOnPage(
  address: string,
  elements: readonly AgentElement[],
): PlantedInstruction[] {
  const words = elements.flatMap(({ label, options, assessment }) =>
    assessment === true ? [] : [label, ...(options ?? []).slice(0, MOST_CHOICES)].map(shownAs),
  );
  return findPlantedInstructions([{ source: address, text: words.join('\n') }]);
}

/**
 * The page as the model is shown it (SPEC 3): one line an element, its ID, what it is, what it
 * says, what it holds and its choices. Each of those is page text, so each is put on one line,
 * cut short and quoted as JSON: no line break or quote in it can make a line of its own, or
 * relabel another element. It reaches the model only as page content
 * (`buildMessages`), never in its instructions.
 */
export function pageView(elements: readonly AgentElement[]): string {
  const quoted = (words: string) => JSON.stringify(shownAs(words));
  return elements
    .map(({ id, role, label, value, options, locked, guarded, withheld, assessment, answered }) => {
      // An assessment is shown with none of its words: nothing about it goes to the model.
      if (assessment === true) return `${id} ${role} (the person's)`;
      // One whose answer is the person's alone shows only that it's answered.
      const holds = value === undefined || withheld === true ? '' : ` = ${quoted(value)}`;
      const shown = (options ?? []).slice(0, MOST_CHOICES).map(shownAs);
      if ((options?.length ?? 0) > MOST_CHOICES) shown.push('…');
      const choices = shown.length === 0 ? '' : ` ${JSON.stringify(shown)}`;
      const given = withheld === true && value !== undefined ? ', answered' : '';
      const marks = [
        locked === true ? ' (locked)' : '',
        guarded === true ? ` (the person's${given})` : '',
        answered === true ? ' (answered as it is)' : '',
      ].join('');
      return `${id} ${role} ${quoted(label)}${holds}${choices}${marks}`;
    })
    .join('\n');
}
