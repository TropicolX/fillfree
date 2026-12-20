import { useEffect, useState, type RefObject } from 'react';
import type { Hook } from '../../research/hooks';
import { useSpeech } from '../../ui/components/use-speech';
import answerOnce from '../onboarding/answer-once.module.css';
import { whichBrowser } from '../onboarding/pin-words';
import type { Hooks } from '../panel/HookTicks';
import type { TapKind } from '../panel/seen';
import { longLineOf, type TapFacts } from '../panel/tap-facts';
import { TapCard, type Tapped } from '../panel/TapCard';
import { tapDraft } from '../panel/tapping';
import { boxesOf, leftLine } from '../panel/why-here';

/*
 * A tap card asked before the queue starts (DESIGN 7): the side panel's tap card for how they
 * work, why, about them, an opinion or a skill check, drawn inside the step's card under the
 * form's question as the step's other cards have theirs. Its draft is written in code from the
 * taps, as nothing their AI would add is asked before the start; a why card offers its posting's
 * own hooks, read as it's shown. "Skip this question" is its way out, as nothing on the page
 * takes their words.
 */
export function StartTap({
  question,
  kind,
  tap,
  heading,
  posting,
  hooksAt,
  onUse,
  onDone,
  onNotAsked,
}: {
  /** The form's question, in its words. */
  question: string;
  kind: TapKind;
  tap: TapFacts;
  heading: RefObject<HTMLHeadingElement | null>;
  /** A why card's application, by its address, for its posting's hooks. */
  posting?: string | undefined;
  /** The hooks in the posting at an address: none where it can't be read. */
  hooksAt?: ((address: string) => Promise<readonly Hook[]>) | undefined;
  /** The draft as they left it, with what they tapped. */
  onUse: (answer: { words: string; tapped: Tapped }) => void;
  /** Left with "Skip this question". */
  onDone: () => void;
  onNotAsked: () => void;
}) {
  // Asked here, not for the whole page: only a capture card has a line to say.
  const speech = useSpeech(whichBrowser());
  // A why card's hooks, read as it's shown: "reading" meanwhile, as on the side panel.
  const reads = kind === 'why' && posting !== undefined && hooksAt !== undefined;
  const [hooks, setHooks] = useState<Hooks | undefined>(reads ? 'reading' : undefined);
  useEffect(() => {
    if (kind !== 'why' || posting === undefined || hooksAt === undefined) return;
    let gone = false;
    hooksAt(posting).then(
      (found) => {
        if (!gone) setHooks(found);
      },
      () => {
        if (!gone) setHooks([]);
      },
    );
    return () => {
      gone = true;
    };
  }, [kind, posting, hooksAt]);
  const { parts } = tap;
  return (
    <TapCard
      kind={kind}
      question={question}
      asks={tap.asks}
      lineLabel={tap.lineLabel}
      {...(tap.line === undefined ? {} : { startLine: tap.line })}
      {...(tap.emptyWords === undefined ? {} : { emptyWords: tap.emptyWords })}
      longLine={longLineOf(kind, tap.offered, tap.asks)}
      write={(tapped, line, said) =>
        tapDraft({ kind, ...tap, ...(hooks === undefined ? {} : { hooks }) }, tapped, line, said)
      }
      hooks={hooks}
      parts={parts === undefined ? [] : boxesOf(parts)}
      leftOut={(tapped, line, said) =>
        parts === undefined ? '' : leftLine(parts, tapped, line, said)
      }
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
