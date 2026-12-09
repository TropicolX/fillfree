import { useEffect, useId, useRef, useState } from 'react';
import type { BankEntry, StoryFields } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import { practiceRound } from '../../questions/practice';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import type { Speech } from '../../ui/components/SayIt';
import { linesOf, type ResumeLine } from './behind';
import { DigBehind } from './DigBehind';
import { FromWriting } from './FromWriting';
import { Practice } from './Practice';
import styles from './stories.module.css';

/**
 * What stocking up works with: the resume, the stories in something pasted, what's heard in a
 * story, and keeping one.
 */
export interface Stocking {
  /** The resume in use, whose lines "From your resume" asks about; none before one's read. */
  profile: () => Promise<Profile | undefined>;
  /** The stories in something pasted, as passages of it (`storiesIn`). */
  find: (text: string) => Promise<readonly string[]>;
  /** What's heard in a story told: their AI's facts, or their own clauses (`heardIn`). */
  hear: (words: string) => Promise<readonly string[]>;
  /** Keeps a story in the bank. */
  keep: (story: StoryFields) => Promise<unknown>;
}

/** A way in, as it's named where what it kept is said. */
const FROM = {
  resume: 'your resume',
  practice: 'interview practice',
  writing: 'what you pasted',
} as const;

/** What a way in kept, said once it's done: "Kept 2 stories from interview practice." */
const keptWords = (count: number, from: keyof typeof FROM): string =>
  count === 0
    ? ''
    : `Kept ${count === 1 ? 'a story' : `${count.toLocaleString()} stories`} from ${FROM[from]}.`;

/** The way in under way: the resume's lines as it started, a round of practice, or pasting. */
type Way =
  | { from: 'resume'; lines: readonly ResumeLine[] }
  | { from: 'practice'; questions: readonly string[] }
  | { from: 'writing' };

/**
 * "Add a story" (SPEC 4.14's stocking up; DESIGN 7's Stories page): the ways in, as cards, and
 * the one started in their place, a step at a time, until it's done or left.
 */
export function AddStory({
  stocking,
  kept,
  speech,
}: {
  stocking: Stocking;
  kept: readonly BankEntry[];
  /** Where the browser would hear them, for telling it out loud; typing only without. */
  speech: Speech | undefined;
}) {
  const heading = useId();
  const [profile, setProfile] = useState<{ read: Profile | undefined }>();
  const [way, setWay] = useState<Way>();
  const [rounds, setRounds] = useState(0);
  const [said, setSaid] = useState('');
  const startResume = useRef<HTMLButtonElement>(null);
  const startPractice = useRef<HTMLButtonElement>(null);
  const startWriting = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // The way just left, whose button takes the keyboard back.
  const left = useRef<Way['from']>(undefined);
  useEffect(() => {
    let gone = false;
    stocking.profile().then(
      (read) => {
        if (!gone) setProfile({ read });
      },
      () => {
        if (!gone) setProfile({ read: undefined });
      },
    );
    return () => {
      gone = true;
    };
  }, [stocking]);
  // Back from a way in, the keyboard goes where it started, or to the section where every line is
  // told now and the button's gone.
  useEffect(() => {
    if (way !== undefined || left.current === undefined) return;
    const start = { resume: startResume, practice: startPractice, writing: startWriting }[
      left.current
    ];
    (start.current ?? title.current)?.focus();
  }, [way]);

  if (way !== undefined) {
    const done = (count: number) => {
      left.current = way.from;
      setSaid(keptWords(count, way.from));
      setWay(undefined);
    };
    const telling = { hear: stocking.hear, keep: stocking.keep, speech, onDone: done };
    if (way.from === 'resume') return <DigBehind lines={way.lines} {...telling} />;
    if (way.from === 'practice') return <Practice questions={way.questions} {...telling} />;
    return <FromWriting find={stocking.find} {...telling} />;
  }

  const lines = linesOf(profile?.read, kept);
  return (
    <section className={styles['add']} aria-labelledby={heading}>
      <div className={styles['head']}>
        <h2 id={heading} ref={title} tabIndex={-1} className={styles['title']}>
          Add a story
        </h2>
        <p role="status" className={styles['said']}>
          {said}
        </p>
      </div>
      <div className={styles['cards']}>
        {profile === undefined ? null : profile.read === undefined ? (
          <ConnectCard
            level={3}
            title="From your resume"
            look="unavailable"
            line="Its lines come here once fillfree has read your resume."
          />
        ) : lines.length === 0 ? (
          <ConnectCard
            level={3}
            title="From your resume"
            look="unavailable"
            line="Every line of your resume has its story."
          />
        ) : (
          <ConnectCard
            level={3}
            title="From your resume"
            line="A line of your resume at a time: what’s the story behind it?"
            action={
              <Button
                ref={startResume}
                variant="secondary"
                onPress={() => {
                  setSaid('');
                  setWay({ from: 'resume', lines });
                }}
              >
                Start
              </Button>
            }
          />
        )}
        <ConnectCard
          level={3}
          title="Interview practice"
          line="Five minutes of questions interviewers ask. Say or type what happened."
          action={
            <Button
              ref={startPractice}
              variant="secondary"
              onPress={() => {
                setSaid('');
                setWay({ from: 'practice', questions: practiceRound(rounds) });
                setRounds(rounds + 1);
              }}
            >
              Start
            </Button>
          }
        />
        <ConnectCard
          level={3}
          title="From a letter or review"
          line="Paste a cover letter, a past answer, a reference or a review, and fillfree finds the stories."
          action={
            <Button
              ref={startWriting}
              variant="secondary"
              onPress={() => {
                setSaid('');
                setWay({ from: 'writing' });
              }}
            >
              Start
            </Button>
          }
        />
      </div>
      <p className={styles['note']}>
        Kept on this device. With an AI connected, your AI reads what you tell or paste here, to
        find the stories and their facts.
      </p>
    </section>
  );
}
