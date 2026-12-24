import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ToggleButton, ToggleButtonGroup, type Key } from 'react-aria-components';
import { Asked } from '../../ui/components/Asked';
import { ChipCheck } from '../../ui/components/ChipCheck';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { MOST_WHY_LINE, type Why } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { LineBox } from '../../ui/components/LineBox';
import tap from '../../ui/components/tap-card.module.css';
import styles from './saving.module.css';
import { whyAsks } from './why-here';

/* What drew them to a job, asked as it's saved (SPEC 4.14's why; DESIGN, "Saving the job on
 * screen"): the why card's chips and line, as the question asks them, kept on its application. */

/** The why card's first question: "What drew you to it?", its chips, "The pay" last. */
const DREW = whyAsks().asks[0];

/** How long after their last tap or keystroke what they've said is kept, in milliseconds. */
const KEEP_AFTER = 600;

/** What they've said, as it's kept: none where they've tapped nothing and written nothing. */
function whyOf(drew: ReadonlySet<Key>, line: string): Why | undefined {
  const tapped = (DREW?.choices ?? []).filter(({ id }) => drew.has(id)).map(({ words }) => words);
  const said = line.trim();
  return tapped.length === 0 && said === '' ? undefined : { drew: tapped, line: said };
}

/**
 * Keeps `why` a moment after it last changed, and what's still unkept as the card goes (another
 * job opened beside the panel, say), so nothing they said hangs on pressing "Done". `now` keeps
 * it at once, for the card's button, and says whether it's kept; `failed` is whether the last try
 * failed.
 */
function useKeptAsTheyGo(why: Why | undefined, keep: (why: Why | undefined) => Promise<boolean>) {
  const said = JSON.stringify(why ?? null);
  // What's kept, as `said` reads: nothing to start, as nothing has been said here.
  const kept = useRef(JSON.stringify(null));
  const latest = useRef({ why, said, keep });
  useEffect(() => {
    latest.current = { why, said, keep };
  });
  const [failed, setFailed] = useState(false);
  const now = useCallback((): Promise<boolean> => {
    const { why: saying, said: words, keep: keepIt } = latest.current;
    if (words === kept.current) return Promise.resolve(true);
    return keepIt(saying).then((ok) => {
      if (ok) kept.current = words;
      setFailed(!ok);
      return ok;
    });
  }, []);
  useEffect(() => {
    if (said === kept.current) return undefined;
    const timer = setTimeout(() => {
      void now();
    }, KEEP_AFTER);
    return () => {
      clearTimeout(timer);
    };
  }, [said, now]);
  useEffect(() => {
    const last = latest;
    return () => {
      const { why: saying, said: words, keep: keepIt } = last.current;
      if (words !== kept.current) void keepIt(saying);
    };
  }, []);
  return { now, failed };
}

/**
 * Under a job just saved: what drew them to it, as the why card asks it at the question, the pay
 * among the chips for their own tracking. Kept on its application as they go, so the question
 * doesn't ask it again; skipped, it does. Its one button says which: "Skip" while nothing's said,
 * "Done", leading the card, once something is (DESIGN, "The why card's one button says what it
 * does"); either keeps what's left and puts the panel back. Where it can't be kept, that's said
 * with its code, and the button pressed again goes on without it.
 */
export function WhyOnSave({
  keep,
  speech,
  onDone,
}: {
  /** Keeps what drew them on the job's application, or with none takes it off: whether it did. */
  keep: (why: Why | undefined) => Promise<boolean>;
  /** The browser's recognition, where it would hear, so the line can be said. */
  speech?: Speech | undefined;
  onDone: () => void;
}) {
  const asked = useId();
  const reason = useId();
  const note = useId();
  const lineId = useId();
  const [drew, setDrew] = useState<ReadonlySet<Key>>(new Set());
  const [line, setLine] = useState('');
  const lineBox = useRef<HTMLTextAreaElement>(null);
  const why = whyOf(drew, line);
  const { now, failed } = useKeptAsTheyGo(why, keep);
  return (
    // As far in as the job just saved, so it comes from the right with it.
    <div
      className={`${card['card'] ?? ''} ${styles['why'] ?? ''}`}
      data-ground="attention"
      data-depth={1}
    >
      {/* The question, and why it's asked now, before the chips that answer it. */}
      <div className={styles['asked']}>
        <Asked as="h3" id={asked}>
          {DREW?.prompt ?? ''}
        </Asked>
        <p id={reason} className={tap['from']}>
          For when the job’s form asks why you want it.
        </p>
      </div>
      <div className={tap['taps']}>
        <div className={tap['tapQuestion']}>
          <ToggleButtonGroup
            selectionMode="multiple"
            selectedKeys={drew}
            onSelectionChange={setDrew}
            aria-labelledby={asked}
            aria-describedby={`${reason} ${note}`}
            className={tap['chips']}
          >
            {DREW?.choices.map((choice) => (
              <ToggleButton key={choice.id} id={choice.id} className={tap['chip']}>
                <ChipCheck />
                {choice.words}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <p id={note} className={tap['from']}>
            The pay stays out of your answer.
          </p>
        </div>
        <label htmlFor={lineId} className={tap['label']}>
          In your own words (optional)
        </label>
        <SayIt
          speech={speech}
          look="icon"
          value={line}
          onChange={setLine}
          onType={() => {
            lineBox.current?.focus();
          }}
        >
          {({ trigger, states }) => (
            <>
              <div className={tap['line']}>
                <LineBox
                  box={lineBox}
                  words={line}
                  id={lineId}
                  className={`${tap['box'] ?? ''} ${tap['grows'] ?? ''}`}
                  maxLength={MOST_WHY_LINE}
                  value={line}
                  onChange={(event) => {
                    setLine(event.target.value);
                  }}
                />
                {trigger}
              </div>
              {states}
            </>
          )}
        </SayIt>
        {failed && <Failure error={ERRORS.whyUnkept} className={styles['unsaved']} step="saving" />}
      </div>
      <span className={styles['done']}>
        <Button
          variant={why === undefined ? 'secondary' : 'primary'}
          onPress={() => {
            // Said already, the failure isn't a reason to stay: the question asks it.
            const told = failed;
            void now().then((ok) => {
              if (ok || told) onDone();
            });
          }}
        >
          {why === undefined ? 'Skip' : 'Done'}
        </Button>
      </span>
    </div>
  );
}
