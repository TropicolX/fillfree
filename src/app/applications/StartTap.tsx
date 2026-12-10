import type { RefObject } from 'react';
import { useSpeech } from '../../ui/components/use-speech';
import answerOnce from '../onboarding/answer-once.module.css';
import { whichBrowser } from '../onboarding/pin-words';
import type { TapKind } from '../panel/seen';
import { longLineOf, type TapFacts } from '../panel/tap-facts';
import { TapCard, type Tapped } from '../panel/TapCard';
import { tapDraft } from '../panel/tapping';

/*
 * A tap card asked before the queue starts (DESIGN 7): the side panel's tap card for how they
 * work, about them, an opinion or a skill check, drawn inside the step's card under the form's
 * question as the step's other cards have theirs. Its draft is written in code from the taps, as
 * nothing their AI would add is asked before the start. "Skip this question" is its way out, as
 * nothing on the page takes their words.
 */
export function StartTap({
  question,
  kind,
  tap,
  heading,
  onUse,
  onDone,
  onNotAsked,
}: {
  /** The form's question, in its words. */
  question: string;
  kind: Exclude<TapKind, 'why'>;
  tap: TapFacts;
  heading: RefObject<HTMLHeadingElement | null>;
  /** The draft as they left it, with what they tapped. */
  onUse: (answer: { words: string; tapped: Tapped }) => void;
  /** Left with "Skip this question". */
  onDone: () => void;
  onNotAsked: () => void;
}) {
  // Asked here, not for the whole page: only a capture card has a line to say.
  const speech = useSpeech(whichBrowser());
  return (
    <TapCard
      question={question}
      asks={tap.asks}
      lineLabel={tap.lineLabel}
      {...(tap.emptyWords === undefined ? {} : { emptyWords: tap.emptyWords })}
      longLine={longLineOf(kind, tap.offered)}
      write={(tapped, line) => tapDraft({ kind, ...tap }, tapped, line)}
      onUse={({ words, tapped }) => {
        onUse({ words, tapped });
      }}
      onType={onDone}
      onNotAsked={onNotAsked}
      speech={speech}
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
