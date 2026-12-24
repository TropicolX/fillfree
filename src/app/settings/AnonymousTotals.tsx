import { useEffect, useId, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { SentReport, TotalsReport } from '../../totals/send';
import type { TotalsSwitch } from '../../totals/switch';
import { Button } from '../../ui/components/Button';
import { Switch } from '../../ui/components/Choice';
import { useGlide } from '../../ui/components/Glide';
import shell from '../shell.module.css';
import { Saved, useChanging } from './Saved';
import styles from './anonymous-totals.module.css';
import { whenWords } from './Usage';

/*
 * Settings' "Anonymous totals" (SPEC 2.9; DESIGN 7, "Settings' Anonymous totals"): the switch,
 * what's counted and what never is, and every report this browser sent in the last 30 days, each
 * as it went.
 */

export interface AnonymousTotalsServices extends TotalsSwitch {
  /** The reports this browser sent, kept 30 days. */
  sent: () => Promise<readonly SentReport[]>;
  now?: () => number;
}

/** The public page the totals are added up on. */
const PAGE = 'https://totals.fillfree.app';

/** How many of the latest reports show before "Show all". */
const FIRST = 7;

/** What's counted, in plain words: SPEC 2.9's list. */
const COUNTED = [
  'Forms filled on Workday, Greenhouse, Lever, Ashby, LinkedIn and other sites: started, finished, fields filled and fields left for you.',
  'Errors shown, by their code.',
  'Setup: the steps reached and finished, whether your resume was read, and the kind of AI connected.',
  'Applications sent, interviews and offers, as numbers.',
  'fillfree’s version, your browser and your computer’s system.',
];

type Read = { on: boolean; sent: readonly SentReport[] } | 'unread';

export function AnonymousTotals({
  read,
  keep,
  watch,
  sent,
  now = Date.now,
}: AnonymousTotalsServices) {
  const [shown, setShown] = useState<Read>();
  const [unsaved, setUnsaved] = useState(false);
  const changing = useChanging();
  const [all, setAll] = useState(false);
  const id = useId();
  // What's saved as far as the section knows, and the latest flip: a save that fails puts the
  // switch back to what last saved, and says so, only while its flip is still the latest.
  const kept = useRef(true);
  const latest = useRef(0);

  useEffect(() => {
    let live = true;
    Promise.all([read(), sent()]).then(
      ([on, reports]) => {
        kept.current = on;
        if (live) setShown({ on, sent: [...reports].sort((a, b) => b.sentAt - a.sentAt) });
      },
      (error: unknown) => {
        logger.error('Settings: the anonymous totals couldn’t be read', error);
        if (live) setShown('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read, sent]);

  // Turned on or off from outside fillfree, as in Firefox's add-ons manager, the switch follows.
  useEffect(
    () =>
      watch?.((on) => {
        kept.current = on;
        setShown((was) => (typeof was === 'object' ? { ...was, on } : was));
      }),
    [watch],
  );

  useGlide();
  const flip = (next: boolean) => {
    const mine = ++latest.current;
    setShown((was) => (typeof was === 'object' ? { ...was, on: next } : was));
    setUnsaved(false);
    const saved = changing('totals');
    // Called in the press itself, as Firefox asks for its permission only then.
    keep(next).then(
      (on) => {
        kept.current = on;
        // Refused by Firefox, the switch goes back with nothing said: the person said no.
        if (on === next) saved();
        else if (latest.current === mine) {
          setShown((was) => (typeof was === 'object' ? { ...was, on } : was));
        }
      },
      (error: unknown) => {
        logger.error('Settings: the anonymous totals couldn’t be turned on or off', error);
        if (latest.current !== mine) return;
        setShown((was) => (typeof was === 'object' ? { ...was, on: kept.current } : was));
        setUnsaved(true);
      },
    );
  };

  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-totals">
      <h2 id="settings-totals" className={shell['sectionTitle']}>
        Anonymous totals
      </h2>
      <p className={`${shell['sectionText'] ?? ''} ${styles['lead'] ?? ''}`}>
        Once a day, fillfree sends counts of what it did. They’re added up with every other
        install’s at{' '}
        <a href={PAGE} target="_blank" rel="noreferrer">
          totals.fillfree.app
        </a>
        , where anyone can see them, and they show the person who makes fillfree which sites it
        fills well and where it fails.
      </p>
      {shown === 'unread' && (
        <Failure error={ERRORS.settingsRead} step="settings" className={styles['problem']} />
      )}
      {typeof shown === 'object' && (
        <>
          <div className={styles['switch']}>
            <Switch
              isSelected={shown.on}
              onChange={flip}
              description="Turning it off deletes what’s counted and not sent yet."
            >
              Send anonymous totals once a day
              <Saved of="totals" />
            </Switch>
            {unsaved && (
              <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
            )}
          </div>
          <h3 id={`${id}-counted`} className={styles['subTitle']}>
            What’s counted
          </h3>
          <ul className={styles['counted']} aria-labelledby={`${id}-counted`}>
            {COUNTED.map((words) => (
              <li key={words}>{words}</li>
            ))}
          </ul>
          <p className={styles['never']}>
            Never your name or email, anything you typed, a job title, a company, a page’s address,
            or an ID.
          </p>
          <h3 id={`${id}-sent`} className={styles['subTitle']}>
            Sent in the last 30 days
          </h3>
          {shown.sent.length === 0 ? (
            <p className={styles['none']}>
              {shown.on
                ? 'Nothing sent yet. The first report goes the day after fillfree counts something.'
                : 'Nothing sent in the last 30 days.'}
            </p>
          ) : (
            <>
              <ul data-glide data-opens className={styles['list']} aria-labelledby={`${id}-sent`}>
                {(all ? shown.sent : shown.sent.slice(0, FIRST)).map(({ sentAt, report }) => (
                  <Sent key={sentAt} when={whenWords(sentAt, now())} report={report} />
                ))}
              </ul>
              {shown.sent.length > FIRST && (
                // One button that stays where it is, so the keyboard's place stays with it.
                <div data-glide className={styles['more']}>
                  <Button
                    variant="link"
                    onPress={() => {
                      setAll(!all);
                    }}
                  >
                    {all ? 'Show fewer' : `Show all ${String(shown.sent.length)}`}
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** A report's fields as it went: what it says of the install, then each count by its name. */
const fieldsOf = ({ version, browser, os, counts }: TotalsReport): [string, string][] => [
  ['version', version],
  ['browser', browser],
  ['os', os],
  ...Object.entries(counts).map(([name, n]): [string, string] => [name, String(n)]),
];

/** A report sent: when it went, opening to what it said. */
function Sent({ when, report }: { when: string; report: TotalsReport }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  useGlide();
  return (
    <li data-glide data-opens data-fades-out className={styles['row']}>
      <AriaButton
        className={styles['open']}
        aria-expanded={open}
        {...(open && { 'aria-controls': id })}
        onPress={() => {
          setOpen(!open);
        }}
      >
        <span className={styles['when']}>{when}</span>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9.5 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </AriaButton>
      {open && (
        <dl id={id} className={styles['report']}>
          {fieldsOf(report).map(([name, value]) => (
            <div key={name} className={styles['field']}>
              <dt className={styles['name']}>{name}</dt>
              <dd className={styles['value']}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}
