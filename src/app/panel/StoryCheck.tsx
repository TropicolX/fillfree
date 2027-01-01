import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Waiting } from '../../ui/components/Waiting';
import { ComesIn } from './ComesIn';
import { ReadBack } from './ReadBack';
import type { StoryDraft } from './story';
import styles from './story-card.module.css';
import type { Said } from '../../bank/entry';

/** The most characters a fact fixed on the check can have: a chip's few words, with room. */
const LONGEST_FIX = 80;

/**
 * The story card's check (SPEC 4.14's "Check the facts"; DESIGN 6): what fillfree heard in the
 * story, as chips. A chip's words open a box to fix it, and its × removes it. "These are right"
 * keeps what's left, each as a fact they confirmed. Only what they keep reaches an answer, so a
 * skip keeps none. Where nothing was heard, or hearing failed, the step is left out (`onDone`).
 */
export function StoryCheck({
  words,
  hear,
  heard: before,
  story,
  onFix,
  onDone,
  lead = 'secondary',
  keeping = false,
  foot,
}: {
  /** The story as told so far, to hear. */
  words: string;
  /**
   * What their AI heard in it, held to their words (`hearStory`), with the people in it said as
   * they said who they are on the card (`StoryDraft.people`).
   */
  hear: (words: string, told: readonly Said[]) => Promise<readonly string[]>;
  /** What was heard, where it's known as the check comes: then it's never read back first. */
  heard?: readonly string[];
  story: StoryDraft;
  /** What was heard as they've now fixed it, for a card they can go back on to have it again. */
  onFix?: (facts: readonly string[]) => void;
  /** Done with the check, with the story as it now is. */
  onDone: (story: StoryDraft) => void;
  /** "These are right": the story card's primary pill, but inside another card. */
  lead?: 'primary' | 'secondary';
  /** While the story is kept, on the Stories page, where that's what "These are right" does. */
  keeping?: boolean;
  /**
   * The story card's foot, given "These are right" to start it, and nothing while the story's read
   * back. Left out on the Stories page, which has its own ways past it.
   */
  foot?: (on?: ReactNode) => ReactNode;
}) {
  const label = useId();
  const [heard, setHeard] = useState(before === undefined ? undefined : [...before]);
  const [fixing, setFixing] = useState<number>();
  const [typed, setTyped] = useState('');
  const chips = useRef<HTMLUListElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  // Read when the hearing answers: the card may have moved on to keep more meanwhile.
  const latest = useRef({ story, onDone });
  useEffect(() => {
    latest.current = { story, onDone };
  });

  // One request a card: a fresh `hear` from a re-render, or a second mount, waits for the first.
  const hearing = useRef<Promise<readonly string[]>>(undefined);
  const known = before !== undefined;
  useEffect(() => {
    if (known) return;
    let live = true;
    hearing.current ??= hear(words, latest.current.story.people ?? []).catch(() => []);
    void hearing.current.then((facts) => {
      if (!live) return;
      if (facts.length === 0) latest.current.onDone(latest.current.story);
      else setHeard([...facts]);
    });
    return () => {
      live = false;
    };
  }, [hear, words, known]);

  // The chips take the keyboard as they come: the step had nothing to focus while it listened,
  // and the button that brought the person here is gone.
  const arrived = heard !== undefined;
  useEffect(() => {
    if (arrived) chips.current?.querySelector<HTMLElement>('button')?.focus();
  }, [arrived]);

  // A fix or a removal gives the keyboard back to the chips, as the list has changed; a chip
  // opened to fix takes it into its box.
  const regain = (to = 'button') => {
    requestAnimationFrame(() => {
      // With no chip left, "These are right" is the next thing to do.
      (chips.current?.querySelector<HTMLElement>(to) ?? keep.current)?.focus();
    });
  };

  if (heard === undefined) {
    return (
      <>
        <Waiting>Reading your story back</Waiting>
        <ReadBack words={words} />
        {foot?.()}
      </>
    );
  }

  /** The chips with the one open to fix as it's typed, where something is: a blank box changes none. */
  const fixed = (as = typed): string[] => {
    const text = as.trim();
    return heard.map((fact, each) => (each === fixing && text !== '' ? text : fact));
  };

  /** The chips as they now stand. */
  const change = (facts: string[]) => {
    setHeard(facts);
    onFix?.(facts);
  };

  const right = (
    <Button
      ref={keep}
      variant={lead}
      isPending={keeping}
      {...(foot === undefined && { working: 'Keeping it' })}
      onPress={() => {
        // A fix still open counts as typed: they meant it, though they didn't press "Done".
        const kept = fixed();
        onDone(kept.length === 0 ? story : { ...story, facts: kept });
      }}
    >
      These are right
    </Button>
  );

  const fix = () => {
    change(fixed());
    setFixing(undefined);
    regain();
  };

  return (
    // In the story's place once it's read, from the right as a step comes; what was heard before
    // comes with the step itself.
    <ComesIn way={known ? undefined : 'onward'}>
      <p id={label} className={styles['prompt']}>
        What I heard
      </p>
      <ul ref={chips} className={styles['facts']} aria-labelledby={label}>
        {heard.map((fact, at) => (
          <li
            key={`${String(at)} ${fact}`}
            className={styles['fact']}
            data-fixing={fixing === at || undefined}
          >
            {fixing === at ? (
              <span className={styles['fixing']}>
                <Field
                  aria-label={`Fix “${fact}”`}
                  grows
                  value={typed}
                  onChange={(text) => {
                    setTyped(text);
                    onFix?.(fixed(text));
                  }}
                  maxLength={LONGEST_FIX}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') fix();
                  }}
                />
                <Button
                  variant="secondary"
                  onPress={() => {
                    fix();
                  }}
                >
                  Done
                </Button>
              </span>
            ) : (
              <span className={styles['chip']}>
                <AriaButton
                  className={styles['chipWords']}
                  aria-label={`Fix ${fact}`}
                  onPress={() => {
                    // One open at a time: a fix still open counts as typed as the next opens.
                    change(fixed());
                    setTyped(fact);
                    setFixing(at);
                    regain('textarea');
                  }}
                >
                  {fact}
                </AriaButton>
                <AriaButton
                  className={styles['remove']}
                  aria-label={`Remove ${fact}`}
                  onPress={() => {
                    // A fix still open counts as typed here too.
                    change(fixed().filter((_, each) => each !== at));
                    setFixing(undefined);
                    regain();
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    aria-hidden="true"
                  >
                    <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                  </svg>
                </AriaButton>
              </span>
            )}
          </li>
        ))}
      </ul>
      {/* A chip's words fix it, which nothing else shows: said, in SPEC 4.14's words. */}
      <p className={styles['hint']}>Tap one to fix it. Only what you keep goes into an answer.</p>
      {foot === undefined ? right : foot(right)}
    </ComesIn>
  );
}
