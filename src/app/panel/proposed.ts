import { isNeverGuessed, type Topic } from '../../engine/classify';
import { entriesAdded, entryLine, sectionKind } from '../../engine/entries';
import { fitWords } from '../../engine/fit';
import type { Answers, Step } from '../../engine/plan';
import { mayAttach, mayOpen } from '../../engine/run';
import { savedWords } from '../../engine/saved-fit';
import type { AddButton } from '../../page/fill/adds';
import { askedBy } from './run-words';

/*
 * What a run will put into a form, shown before the person says "Fill it" (SPEC 4.7: "shows the
 * proposed values, and fills them only after the user confirms"). Plain code, from the plan.
 */

/** One value a run will put in. */
export interface Proposed {
  /** The field's ID on the page, as the reader gave it. */
  id: string;
  /** The field's question, in the form's words. */
  asked: string;
  /**
   * What goes in: words, a choice, the resume's or the cover letter's file name, or the saved
   * answer a list is chosen by.
   */
  value: string;
  /**
   * Where it's from: the profile, a saved answer, an answer kept from an earlier form, the
   * resume's own file, or their cover letter for the job.
   */
  from: 'profile' | 'saved' | 'kept' | 'file' | 'job' | 'letter';
  /** What a cover letter is, said under its file's name. */
  said?: string;
  /** The company a kept answer's words named as the one it was for, where they named one. */
  company?: string;
  /** Whether fillfree is sure of it. One bent to fit (a year written as a whole date) isn't. */
  sure: boolean;
  /** What the field asks for, where code fills it from the profile or a saved answer. */
  topic?: Topic;
}

/**
 * The values a run will put in, in the form's order: each field code fills, the resume and the
 * cover letter where the form asks for one and fillfree kept it (each once, as a run attaches
 * each once), and each list a run opens for a saved answer, by that answer. As many as "Ready to
 * fill" counts. Then each job and school a run adds with the form's own "Add" (`adds`), under
 * what the button adds, as many as "and add" counts.
 */
export function proposedOf(
  steps: readonly Step[],
  answers: Answers,
  adds: readonly AddButton[] = [],
): Proposed[] {
  return [...fieldRows(steps, answers), ...entryRows(steps, answers, adds)];
}

/** The jobs and schools a run adds, a row each, under the section the form's button adds. */
function entryRows(
  steps: readonly Step[],
  { profile }: Answers,
  adds: readonly AddButton[],
): Proposed[] {
  if (profile === undefined) return [];
  const added = entriesAdded(
    steps.map((step) => step.field),
    profile,
    adds,
  );
  return (['job', 'school'] as const).flatMap((kind) => {
    const button = adds.find((each) => sectionKind(each.section) === kind);
    if (button === undefined) return [];
    return added[kind].map((entry, index) => ({
      id: `${button.id}:${String(index)}`,
      asked: button.section,
      value: entryLine(entry),
      from: 'profile' as const,
      sure: true,
    }));
  });
}

/** What a cover letter kept for the job is: its length, and whether it was written before now. */
const letterLine = ({ words, changed }: { words: number; changed: boolean }) =>
  changed
    ? 'Your cover letter for this job, written before your profile or the posting changed.'
    : `Your cover letter for this job, ${words.toLocaleString('en-GB')} words.`;

function fieldRows(steps: readonly Step[], answers: Answers): Proposed[] {
  const attached = new Set<string>();
  return steps.flatMap((step): Proposed[] => {
    const { id } = step.field;
    const asked = askedBy(step.field);
    if (step.by === 'code') {
      const value = fitWords(step.fit);
      const sure = step.fit.sure;
      if (step.kept === undefined) {
        return [{ id, asked, value, from: step.from, sure, topic: step.topic }];
      }
      const { company } = step.kept;
      return [
        { id, asked, value, from: 'kept', ...(company === undefined ? {} : { company }), sure },
      ];
    }
    const { resume, coverLetter } = answers;
    if (!attached.has(step.topic) && mayAttach(step, answers)) {
      attached.add(step.topic);
      if (step.topic === 'resume' && resume !== undefined) {
        return [{ id, asked, value: resume.name, from: 'file', sure: true }];
      }
      if (step.topic === 'cover-letter' && coverLetter !== undefined) {
        const { file } = coverLetter;
        return [
          {
            id,
            asked,
            value: file.name,
            from: 'letter',
            said: letterLine(coverLetter),
            sure: true,
          },
        ];
      }
    }
    if (mayOpen(step, answers) && isNeverGuessed(step.topic)) {
      const words = savedWords(
        step.field,
        step.topic,
        answers.saved,
        answers.workIn,
        answers.jobIn,
      );
      return words === undefined ? [] : [{ id, asked, value: words, from: 'saved', sure: true }];
    }
    return [];
  });
}
