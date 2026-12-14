import { entriesFor, notesOf, storiesOf } from '../app/panel/drafts';
import { writeAnswer, type Checked } from '../writing/checked';
import { namedOn } from '../writing/people';
import type { Ask } from '../writing/rewrite';
import { jobsOf } from '../writing/tense';
import { voiceFor, voiceLines } from '../writing/voice';
import type { Answering, Told } from '../writing/write';
import { trackOf } from './best-fit';
import type { MadeUpPerson } from './made-up-people';
import { SAMPLE_QUESTIONS, type SampleQuestion } from './sample-set';

/*
 * The set's questions drafted for each made-up person through fillfree's own
 * drafting, as the side panel drafts them (`drafting.ts`), for the checks on every answer to run
 * on. Each question is its own application: the set doesn't say which came from one form. Each is
 * drafted as one draft, as it is once they've picked between two versions three times (DESIGN 6).
 */

/** The set's questions whose drafts come from what they told fillfree (SPEC 4.14). */
export const FROM_THE_BANK: readonly SampleQuestion[] = SAMPLE_QUESTIONS.filter(
  ({ field, kind }) =>
    (field === 'text' || field === 'longText') &&
    (kind === 'a-time-when' || kind === 'how-you-work' || kind === 'about-you'),
);

/** The most entries their AI can say don't answer a question before it's left (`drafting.ts`). */
const MOST_TRIED = 2;

/** One of the set's questions, drafted for a made-up person. */
export interface Drafted {
  readonly question: SampleQuestion;
  /** The entries it was written from, in order: each but the last said not to answer it. */
  readonly tried: readonly Told[];
  /** What came of the last: its draft, checked, or nothing where its request failed. */
  readonly checked: Checked | undefined;
  /** What the last was written from, as the request was asked: none where no entry fits. */
  readonly answering: Answering | undefined;
}

/**
 * A question's draft for them, as the side panel writes it: from the entry that fits it best
 * (`entriesFor`), and where their AI says a story or a note doesn't answer it, from the next story
 * or the next note on its shelf, up to `MOST_TRIED` said not to. Written their way, polished, with
 * their profile's jobs and names.
 */
export async function draftedFor(
  { profile, bank }: MadeUpPerson,
  question: SampleQuestion,
  ask: Ask,
): Promise<Drafted> {
  const asking = { profileId: profile.id, track: trackOf(profile) };
  const fit = entriesFor(question.asked, bank, asking, question.kind);
  const voice = voiceLines(voiceFor(profile, bank));
  const tried: Told[] = [];
  let entry = fit[0];
  let checked: Checked | undefined;
  let answering: Answering | undefined;
  while (entry !== undefined) {
    tried.push(entry);
    answering = {
      question: question.asked,
      ...(question.hint === undefined ? {} : { hint: question.hint }),
      entry,
      ...(voice.length === 0 ? {} : { voice }),
      polish: 'polish',
      jobs: jobsOf(profile),
      named: namedOn(profile),
    };
    checked = await writeAnswer(answering, ask);
    if (checked?.ok !== false || checked.why !== 'not an answer to it') break;
    if (tried.length >= MOST_TRIED) break;
    entry = [...storiesOf(entry, fit), ...notesOf(entry, fit)].find(
      (next) => !tried.includes(next),
    );
  }
  return { question, tried, checked, answering };
}

/** Each of the set's questions drafted from the bank, for them, one after another. */
export async function draftedAll(person: MadeUpPerson, ask: Ask): Promise<Drafted[]> {
  const drafted: Drafted[] = [];
  for (const question of FROM_THE_BANK) drafted.push(await draftedFor(person, question, ask));
  return drafted;
}
