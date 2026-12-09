import { z } from 'zod';
import type { Field, FieldKind } from '../page/snapshot/fields';
import type { Posting } from './posting';

/** One of a question's controls, as Greenhouse's public API describes it. */
const Control = z.object({
  name: z.string(),
  type: z.string(),
  values: z
    .array(z.object({ label: z.string(), value: z.union([z.string(), z.number()]) }))
    .nullish(),
});
const Question = z.object({
  label: z.string(),
  required: z.boolean().nullish(),
  fields: z.array(Control),
});
/** A job with its application form: the employer's questions, where it is, and the EEOC ones. */
const Job = z.object({
  questions: z.array(Question),
  location_questions: z.array(Question).nullish(),
  compliance: z.array(z.object({ questions: z.array(Question).nullish() })).nullish(),
});

/**
 * The kind of field each of Greenhouse's control types is on its page: a list there is a
 * typeahead whose options show once it's opened. A type that isn't
 * here is out of sight on the page (`input_hidden`), or one fillfree doesn't know.
 */
const KINDS: Readonly<Record<string, FieldKind>> = {
  input_text: 'text',
  textarea: 'longText',
  input_file: 'file',
  multi_value_single_select: 'combobox',
  multi_value_multi_select: 'checkboxes',
};

/**
 * A question as the form engine reads one off a page. Its ID is the control's name, which is the
 * ID its element has on the page. Where a question offers two controls, a file to attach or
 * words to paste in its place, the first is the question.
 */
function fieldOf(question: z.infer<typeof Question>): Field | undefined {
  const [control] = question.fields;
  const kind = control === undefined ? undefined : KINDS[control.type];
  if (control === undefined || kind === undefined) return undefined;
  return {
    id: control.name,
    kind,
    label: question.label,
    group: '',
    hint: '',
    value: kind === 'file' || kind === 'checkboxes' ? [] : '',
    options: (control.values ?? []).map(({ label, value }) => ({
      label,
      value: String(value),
      chosen: false,
    })),
    required: question.required === true,
    locked: false,
    limits: {},
  };
}

/**
 * A posting's questions, read from its board before its page is opened, as the form engine reads
 * a page's: so a form can be planned, and what it will ask the person known, with no tab open
 * (the queue's questions before it starts, SPEC 4.9). Greenhouse's public API gives a job's whole
 * form; the other boards' give none, and neither does a front page, a job that's gone, or an
 * answer that isn't a form. One request, with no cookies.
 */
export async function questionsOf(
  posting: Posting,
  send: typeof fetch = fetch,
): Promise<Field[] | undefined> {
  const { board, company, job } = posting;
  if (board !== 'greenhouse' || company === undefined || job === undefined) return undefined;
  const address = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company)}/jobs/${encodeURIComponent(job)}?questions=true`;
  let answer: unknown;
  try {
    const reply = await send(address, {
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
    if (!reply.ok) return undefined;
    answer = await reply.json();
  } catch {
    return undefined;
  }
  const form = Job.safeParse(answer).data;
  if (form === undefined) return undefined;
  return [
    ...form.questions,
    ...(form.location_questions ?? []),
    ...(form.compliance ?? []).flatMap((block) => block.questions ?? []),
  ].flatMap((question) => fieldOf(question) ?? []);
}
