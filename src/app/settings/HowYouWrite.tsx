import { useEffect, useId, useRef, useState } from 'react';
import { ERRORS, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { Radio, RadioGroup } from '../../ui/components/Choice';
import { useGlide } from '../../ui/components/Glide';
import { Segmented } from '../../ui/components/Tabs';
import { showToast } from '../../ui/components/Toast';
import type { DraftChange } from '../../writing/draft-change';
import {
  foundIn,
  POLISHES,
  quoted,
  withChoice,
  type Polish,
  type Trait,
  type Voice,
  type VoiceChoice,
  UNTIL_KNOWN,
} from '../../writing/voice';
import { listed } from '../panel/how-you-work';
import shell from '../shell.module.css';
import { Saved, useChanging } from './Saved';
import styles from './how-you-write.module.css';

/*
 * Settings' "How fillfree writes as you" (SPEC 4.14's voice profile and polish setting; DESIGN 7):
 * how much fillfree changes their words, and the five things it found in their writing, each of
 * which they can choose for themselves and give back for fillfree to work out. Those it can't tell
 * yet and they haven't chosen fold into one line until they open them. Under them, the drafts they
 * changed that it learns from, which they can forget.
 */

/**
 * What the section shows: what their writing shows, what they chose, the polish setting, and how
 * many drafts they changed are kept (every profile's, as "Forget them" forgets them all).
 */
export interface HowYouWriteNow {
  voice: Voice;
  chosen: VoiceChoice;
  polish: Polish;
  changed: number;
}

/** What the section reads and keeps. Saves settle in the order they're made. */
export interface HowYouWriteServices {
  read: () => Promise<HowYouWriteNow>;
  /** Keeps their choice of one trait, or, given none, lets fillfree work it out again. */
  choose: <T extends Trait>(trait: T, value: VoiceChoice[T] | undefined) => Promise<unknown>;
  setPolish: (polish: Polish) => Promise<unknown>;
  /** Forgets every draft they changed, giving back what it forgot, for "Undo". */
  forget: () => Promise<readonly DraftChange[]>;
  /** Puts back what "Forget them" forgot, as it was. */
  putBack: (changes: readonly DraftChange[]) => Promise<unknown>;
}

/** "1 draft", "3 drafts". */
const draftsWords = (count: number) => (count === 1 ? '1 draft' : `${String(count)} drafts`);

const POLISH_CHOICES: Readonly<Record<Polish, { title: string; about: string }>> = {
  polish: {
    title: 'Polish it',
    about:
      'Keeps your meaning and your words where it can, fixes the grammar, and follows your spelling.',
  },
  close: {
    title: 'Keep it close to how I said it',
    about: 'Keeps your words and the way you put them, and fixes only what’s wrong.',
  },
};

/** Each trait as a row: its label, its choices, and what it is in "Let fillfree work it out for …". */
const ROWS: readonly {
  trait: Trait;
  label: string;
  about: string;
  options: readonly { id: string; title: string }[];
}[] = [
  {
    trait: 'sentences',
    label: 'Sentences',
    about: 'your sentences',
    options: [
      { id: 'short', title: 'Short' },
      { id: 'medium', title: 'Medium' },
      { id: 'long', title: 'Long' },
    ],
  },
  {
    trait: 'contractions',
    label: 'Contractions',
    about: 'your contractions',
    options: [
      { id: 'use', title: 'Use them' },
      { id: 'in-full', title: 'Write words out' },
    ],
  },
  {
    trait: 'spelling',
    label: 'Spelling',
    about: 'your spelling',
    options: [
      { id: 'british', title: 'British' },
      { id: 'american', title: 'American' },
    ],
  },
  {
    trait: 'tone',
    label: 'Words',
    about: 'your words',
    options: [
      { id: 'everyday', title: 'Everyday' },
      { id: 'formal', title: 'Formal' },
    ],
  },
  {
    trait: 'self',
    label: '“I” or “we”',
    about: '“I” or “we”',
    options: [
      { id: 'i', title: '“I”' },
      { id: 'mostly-i', title: 'Mostly “I”' },
      { id: 'we', title: '“We” as often' },
    ],
  },
];

/** What fillfree found of a trait, in their own words where it has some. */
function foundWords(trait: Trait, voice: Voice): string {
  if (trait === 'sentences' && voice.sentences !== undefined) {
    return `From your writing: about ${String(voice.sentences.words)} words a sentence.`;
  }
  const like = trait === 'self' || trait === 'sentences' ? [] : (voice[trait]?.like ?? []);
  return like.length === 0 ? 'From your writing.' : `From your writing, like ${quoted(like)}.`;
}

export function HowYouWrite({ read, choose, setPolish, forget, putBack }: HowYouWriteServices) {
  const [shown, setShown] = useState<HowYouWriteNow | 'unread'>();
  const [unsaved, setUnsaved] = useState(false);
  const [unforgotten, setUnforgotten] = useState(false);
  const changing = useChanging();
  const title = useRef<HTMLHeadingElement>(null);
  // "Forget them", which takes the focus once "Undo" has drawn its line again.
  const forgetLink = useRef<HTMLButtonElement>(null);
  const forgetAgain = useRef(false);
  const rows = useRef(new Map<Trait, HTMLDivElement>());
  // Rows with nothing to light that they opened to choose, or gave back, shown while the page is.
  const [opened, setOpened] = useState<ReadonlySet<Trait>>(new Set());
  // The row given back, whose lit pill takes the focus once it's drawn again, as its link goes.
  const refocus = useRef<Trait | undefined>(undefined);
  // What's saved as far as the section knows, and the latest change asked of each setting: a save
  // that fails puts its setting back only while it's still the latest.
  const kept = useRef<Pick<HowYouWriteNow, 'chosen' | 'polish'>>({
    chosen: {},
    polish: POLISHES[0],
  });
  const asked = useRef(new Map<Trait | 'polish', number>());
  const id = useId();

  useGlide();
  useEffect(() => {
    const trait = refocus.current;
    if (trait === undefined) return;
    refocus.current = undefined;
    const row = rows.current.get(trait);
    const radio =
      row?.querySelector<HTMLInputElement>('input[type="radio"]:checked') ??
      row?.querySelector<HTMLInputElement>('input[type="radio"]');
    radio?.focus();
  });

  useEffect(() => {
    if (!forgetAgain.current) return;
    forgetAgain.current = false;
    forgetLink.current?.focus();
  });

  useEffect(() => {
    let live = true;
    read().then(
      (now) => {
        if (!live) return;
        kept.current = { chosen: now.chosen, polish: now.polish };
        setShown(now);
      },
      () => {
        if (live) setShown('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read]);

  /**
   * Saves a change to one setting, already on screen. Where it doesn't save, and it's still the
   * latest change asked of that setting, the setting goes back to what last saved, and says so; a
   * later change, to it or to another, stands on its own save.
   */
  const save = (
    setting: Trait | 'polish',
    saving: Promise<unknown>,
    saved: () => void,
    putBack: () => void,
  ) => {
    const at = (asked.current.get(setting) ?? 0) + 1;
    asked.current.set(setting, at);
    setUnsaved(false);
    const say = changing(setting);
    saving.then(
      () => {
        // Saves settle in the order they're made, so this one is what's stored now.
        saved();
        say();
      },
      () => {
        if (at !== asked.current.get(setting)) return;
        putBack();
        setUnsaved(true);
      },
    );
  };

  /** Keeps a trait as chosen, or gives it back. */
  const keep = <T extends Trait>(trait: T, value: VoiceChoice[T] | undefined) => {
    if (shown === undefined || shown === 'unread') return;
    setShown({ ...shown, chosen: withChoice(shown.chosen, trait, value) });
    save(
      trait,
      choose(trait, value),
      () => {
        kept.current = { ...kept.current, chosen: withChoice(kept.current.chosen, trait, value) };
      },
      () => {
        const back = kept.current.chosen[trait];
        setShown((now) =>
          now === undefined || now === 'unread'
            ? now
            : { ...now, chosen: withChoice(now.chosen, trait, back) },
        );
      },
    );
  };

  /** Gives a trait back, and keeps focus in its row as the link goes, the row staying shown. */
  const giveBack = (trait: Trait) => {
    refocus.current = trait;
    setOpened((now) => new Set(now).add(trait));
    keep(trait, undefined);
  };

  const polish = (value: Polish) => {
    if (shown === undefined || shown === 'unread') return;
    setShown({ ...shown, polish: value });
    save(
      'polish',
      setPolish(value),
      () => {
        kept.current = { ...kept.current, polish: value };
      },
      () => {
        const back = kept.current.polish;
        setShown((now) => (now === undefined || now === 'unread' ? now : { ...now, polish: back }));
      },
    );
  };

  /** Reads it all again, where what it learns from has changed: what it found changes with it. */
  const readAgain = () =>
    read().then(
      (now) => {
        kept.current = { chosen: now.chosen, polish: now.polish };
        setShown(now);
      },
      () => undefined,
    );

  /**
   * "Forget them" (DESIGN 7): every draft they changed deleted at once, the line gone, the focus on
   * the section's title, and a toast with "Undo" that puts them back, with the focus on "Forget
   * them" again, as a story put back has it on its row.
   */
  const forgetThem = async () => {
    let forgotten: readonly DraftChange[];
    try {
      forgotten = await forget();
    } catch {
      setUnforgotten(true);
      return;
    }
    setUnforgotten(false);
    setShown((now) => (now === undefined || now === 'unread' ? now : { ...now, changed: 0 }));
    title.current?.focus();
    void readAgain();
    const undo = async () => {
      try {
        await putBack(forgotten);
      } catch {
        showToast({ text: withCode(ERRORS.draftsPutBack), undo });
        return;
      }
      forgetAgain.current = true;
      setShown((now) =>
        now === undefined || now === 'unread' ? now : { ...now, changed: forgotten.length },
      );
      await readAgain();
    };
    showToast({
      text:
        forgotten.length === 1
          ? 'fillfree forgot the draft you changed.'
          : `fillfree forgot the ${draftsWords(forgotten.length)} you changed.`,
      undo,
    });
  };

  const found = shown === undefined || shown === 'unread' ? {} : foundIn(shown.voice);
  // The rows with nothing to light (DESIGN 7), folded into one line until they're opened.
  const folded =
    shown === undefined || shown === 'unread'
      ? []
      : ROWS.filter(
          ({ trait }) =>
            shown.chosen[trait] === undefined &&
            found[trait] === undefined &&
            UNTIL_KNOWN[trait] === undefined &&
            !opened.has(trait),
        );
  const drawn = ROWS.filter((each) => !folded.includes(each));

  return (
    <section data-glide className={shell['section']} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={shell['sectionTitle']} ref={title} tabIndex={-1}>
        How fillfree writes as you
      </h2>
      <p className={shell['sectionText']}>
        fillfree writes your answers the way you write. It works this out from your resume and what
        you’ve told it, and you can change any of it.
      </p>
      {shown === 'unread' && (
        <Failure error={ERRORS.settingsRead} step="settings" className={styles['problem']} />
      )}
      {shown !== undefined && shown !== 'unread' && (
        <div className={styles['choices']}>
          <RadioGroup
            label="How much fillfree changes your words"
            value={shown.polish}
            onChange={(value) => {
              const chosen = POLISHES.find((each) => each === value);
              if (chosen) polish(chosen);
            }}
          >
            {POLISHES.map((each) => (
              <Radio key={each} value={each} description={POLISH_CHOICES[each].about}>
                {POLISH_CHOICES[each].title}
                {each === shown.polish && <Saved of="polish" />}
              </Radio>
            ))}
          </RadioGroup>
          <div className={styles['found']}>
            <h3 className={styles['subTitle']}>What fillfree found in your writing</h3>
            {drawn.map(({ trait, label, about, options }) => {
              const mine = shown.chosen[trait];
              const lit = mine ?? found[trait] ?? UNTIL_KNOWN[trait];
              const lineId = `${id}-${trait}`;
              const line =
                mine !== undefined ? (
                  <p className={[styles['line'], styles['chosen']].join(' ')}>
                    <span id={lineId}>Your choice.</span>
                    <Button
                      variant="link"
                      aria-label={`Let fillfree work it out for ${about}`}
                      onPress={() => {
                        giveBack(trait);
                      }}
                    >
                      Let fillfree work it out
                    </Button>
                  </p>
                ) : found[trait] !== undefined ? (
                  <p id={lineId} className={styles['line']}>
                    {foundWords(trait, shown.voice)}
                  </p>
                ) : UNTIL_KNOWN[trait] !== undefined ? (
                  <p id={lineId} className={styles['line']}>
                    What fillfree uses until it can tell from your writing.
                  </p>
                ) : (
                  <p id={lineId} className={styles['line']}>
                    Not enough of your writing to tell yet.
                  </p>
                );
              return (
                <div
                  key={trait}
                  data-glide
                  data-opens
                  className={styles['row']}
                  ref={(row) => {
                    if (row) rows.current.set(trait, row);
                    else rows.current.delete(trait);
                  }}
                >
                  <span className={styles['label']} aria-hidden="true">
                    {label}
                  </span>
                  <div className={shell['besideControl']}>
                    <Segmented
                      label={label}
                      options={options}
                      value={lit}
                      onChange={(value) => {
                        const option = options.find((each) => each.id === value);
                        if (option) keep(trait, option.id as VoiceChoice[typeof trait]);
                      }}
                      onPressLit={() => {
                        // What fillfree found or uses, kept as theirs, so more writing won't change
                        // it.
                        if (mine === undefined && lit !== undefined) keep(trait, lit);
                      }}
                      describedBy={lineId}
                    />
                    <Saved of={trait} />
                  </div>
                  {line}
                </div>
              );
            })}
            {folded.length > 0 && (
              <p data-glide data-fades-out className={[styles['line'], styles['chosen']].join(' ')}>
                <span id={`${id}-folded`}>
                  {`Not enough of your writing to tell yet: ${listed(folded.map(({ label }) => label))}.`}
                </span>
                <Button
                  variant="link"
                  aria-describedby={`${id}-folded`}
                  onPress={() => {
                    refocus.current = folded[0]?.trait;
                    setOpened((now) => new Set([...now, ...folded.map(({ trait }) => trait)]));
                  }}
                >
                  {folded.length === 1 ? 'Choose it myself' : 'Choose them myself'}
                </Button>
              </p>
            )}
          </div>
          {shown.changed > 0 && (
            <p data-glide data-fades-out className={[styles['line'], styles['chosen']].join(' ')}>
              <span id={`${id}-changed`}>
                Learned from {draftsWords(shown.changed)} you changed. Your latest changes go to
                your AI as examples when it answers a similar question.
              </span>
              <Button
                variant="link"
                ref={forgetLink}
                aria-describedby={`${id}-changed`}
                onPress={() => {
                  void forgetThem();
                }}
              >
                Forget them
              </Button>
            </p>
          )}
          {unforgotten && (
            <Failure error={ERRORS.draftsForgotten} step="settings" className={styles['problem']} />
          )}
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </div>
      )}
    </section>
  );
}
