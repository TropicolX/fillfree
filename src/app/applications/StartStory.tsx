import type { RefObject } from 'react';
import type { Said } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import { sparksFor } from '../../questions/sparks';
import { useSpeech } from '../../ui/components/use-speech';
import { namedOn } from '../../writing/people';
import answerOnce from '../onboarding/answer-once.module.css';
import { whichBrowser } from '../onboarding/pin-words';
import type { StoryDraft } from '../panel/story';
import { wheresFrom } from '../panel/story';
import { StoryCard } from '../panel/StoryCard';

/*
 * A story card asked before the queue starts (DESIGN 7): the side panel's story card, drawn inside
 * the step's card under the form's question as the step's other cards have theirs, with "Skip this
 * question" for its way out, as nothing on the page takes their words.
 */
export function StartStory({
  question,
  profile,
  heading,
  hear,
  onKeep,
  onDone,
  onNotAsked,
}: {
  /** The form's question, in its words. */
  question: string;
  /** The profile the runs fill from: the places it asks about, and the names it never asks of. */
  profile: Profile | undefined;
  heading: RefObject<HTMLHeadingElement | null>;
  /** What their AI hears in the story, for its check; left out with none, and the check too. */
  hear: ((words: string, told: readonly Said[]) => Promise<readonly string[]>) | undefined;
  /** Keeps the story so far: called after each step with all of it. */
  onKeep: (story: StoryDraft) => void;
  /** It's done with: told to its end, or left with "Skip this question". */
  onDone: () => void;
  onNotAsked: () => void;
}) {
  // Asked here, not for the whole page: only a story card has a box to say it into.
  const speech = useSpeech(whichBrowser());
  return (
    <StoryCard
      question={question}
      sparks={sparksFor(question)}
      wheres={wheresFrom(profile)}
      known={[...namedOn(profile), ...(profile?.skills ?? []).map(({ name }) => name)]}
      {...(hear === undefined ? {} : { hear })}
      speech={speech}
      onKeep={onKeep}
      onClose={onDone}
      onType={onDone}
      onNotAsked={onNotAsked}
      inside={{
        heading: (
          <h4 ref={heading} tabIndex={-1} className={answerOnce['sectionQuestion']}>
            {question}
          </h4>
        ),
        leave: 'Skip this question',
      }}
    />
  );
}
