import { formAway, postingAt } from '../../boards/posting';
import { classify } from '../../engine/classify';
import type { Field } from '../../page/snapshot/fields';
import { assessmentIn } from '../../questions/assessment';

/*
 * What of a page on an employers' board is its application's (DESIGN, "Only the application's own
 * fields"). A board has fields of its own there too: a search and lists to narrow the jobs at an
 * employer's front page, a list of languages, a box where the employer's own people sign in.
 */

/** A page as fillfree's script read it. */
interface Page {
  fields: readonly Field[];
  address?: string | undefined;
}

/** The posting an address is on a board whose pages were studied: all of them but Workday's. */
const studied = (address: string | undefined) => {
  const posting = address === undefined ? undefined : postingAt(address);
  return posting?.board === 'workday' ? undefined : posting;
};

/**
 * A page's fields, less those its board has beside the application. One there that must be
 * answered, or that's the person's alone or an assessment, stays, as the agent asks them those
 * wherever they are (`isAside`). On any other site all stay, as a form there can be split over
 * several.
 */
export function ownFields({ fields, address }: Page): Field[] {
  const isBeside = (field: Field) =>
    field.apart === true &&
    !field.required &&
    !classify(field).neverGuessed &&
    assessmentIn(field) === undefined;
  return studied(address) === undefined ? [...fields] : fields.filter((each) => !isBeside(each));
}

const takesAFile = (fields: readonly Field[]) => fields.some(({ kind }) => kind === 'file');

/**
 * Whether a page is an employer's list of jobs on a board: its address names no job, and it takes
 * no file, as a form to leave a resume for any job does.
 */
export function isJobList({ fields, address }: Page): boolean {
  const posting = studied(address);
  return posting !== undefined && posting.job === undefined && !takesAFile(fields);
}

/**
 * Whether a page is a job's posting alone, whose form is somewhere else: a field or two on it that
 * needn't be answered is the board's own. A board can open the form in the posting's place, at the
 * same address, and that has more, or one that must be answered, or takes a file.
 */
export const isBarePosting = ({ fields, address }: Page): boolean =>
  address !== undefined &&
  formAway(address) !== undefined &&
  fields.length < 3 &&
  !takesAFile(fields) &&
  !fields.some(({ required }) => required);
