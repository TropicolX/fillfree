import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import type { Profile } from '../../profiles/profile';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { firstLine } from '../../writing/first-line';
import { Ended, Followed } from '../ai-sign-in/Followed';
import type { ListedWayIn } from '../ai-sign-in/listed';
import { useWayIn } from '../ai-sign-in/use-way-in';
import type { Ending } from '../ai-sign-in/way-in';
import { AiDesk } from './AiDesk';
import styles from './connect-page.module.css';
import type { ResumeState } from './ResumeStep';
import { StepPage } from './StepPage';
import step from './step.module.css';

/** What every connect page is given by setup. */
export interface ConnectPageProps {
  bar: ReactNode;
  own: Profile | undefined;
  resume: ResumeState;
  connections: Pick<Connections, 'list' | 'save'>;
  /** It answered, and it's kept. */
  onConnected: (made: Made) => void;
  /** Back to the ways in, for another. */
  onElsewhere: () => void;
}

/**
 * Connecting an AI by what's typed here (DESIGN.md section 7, "An AI connected, followed"): a key
 * of theirs, or a server's address. Part of setup's AI step, with the same paper beside it: what's
 * typed on a card, then the steps in its place, and then back on the step, which says it works.
 */
export function ConnectPage({
  title,
  lead,
  find,
  isOnline,
  wayFrom,
  toFix,
  children,
  ...page
}: ConnectPageProps & {
  title: string;
  lead: string;
  /** The button's words. */
  find: string;
  /** Whether there's no connecting it without the internet. */
  isOnline: boolean;
  /** The way in by what's typed, or nothing where that can't be tried, which its field then says. */
  wayFrom: () => ListedWayIn | undefined;
  /** What puts an ending right, where that's more than its words. */
  toFix?: (ending: Ending) => ReactNode;
  /** The fields: what's wrong with what was typed, and what to call as it's changed. */
  children: (typed: { refused: string | undefined; onEdited: () => void }) => ReactNode;
}) {
  const { bar, own, resume, connections, onConnected, onElsewhere } = page;
  const [news, setNews] = useState('');
  const trial = useMemo(() => firstLine(own), [own]);
  const way = useRef<ListedWayIn>(undefined);
  const { now, start, stop, leave } = useWayIn({ connections, trial, onConnected, say: setNews });
  // Left while it's being tried, it isn't wanted: kept later, it would bring them back here.
  const atTheEnd = useRef(stop);
  useEffect(() => {
    atTheEnd.current = stop;
  });
  useEffect(
    () => () => {
      atTheEnd.current();
    },
    [],
  );
  const isRefused = now?.is === 'ended' && now.ending.onField === true;
  const isTyping = now === undefined || isRefused;
  // Where the keyboard is as it's refused: the field that puts it right.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (isRefused) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [isRefused]);
  const go = () => {
    way.current = wayFrom();
    if (way.current !== undefined) start(way.current);
  };
  const again = () => {
    if (way.current !== undefined) start(way.current);
  };
  const at = now?.is === 'going' ? (now.way.steps[now.at]?.title ?? title) : title;
  return (
    <StepPage
      bar={bar}
      title={at}
      {...(now?.is === 'going' ? { state: at } : { state: isTyping ? 'typing' : 'ended', lead })}
      desk={
        <AiDesk
          own={own}
          resume={resume}
          asked={{ is: now?.is === 'going' && now.at > 1 && trial ? 'writing' : 'waiting' }}
          isStill={now?.is === 'going'}
        />
      }
      // A refusal is read out with its field, which has the keyboard.
      says={isRefused ? undefined : news}
    >
      {isTyping && (
        <form
          ref={form}
          // What was refused may be tried again as it is.
          noValidate
          className={`${styles['card'] ?? ''} ${step['comes'] ?? ''}`}
          onSubmit={(event) => {
            event.preventDefault();
            go();
          }}
        >
          {children({
            refused: isRefused ? `${now.ending.title} ${now.ending.body}` : undefined,
            onEdited: () => {
              if (isRefused) leave();
            },
          })}
          <div className={styles['acts']}>
            <NeedsInternet where={isOnline}>
              <Button type="submit" variant="primary">
                {find}
              </Button>
            </NeedsInternet>
            <Button variant="link" onPress={onElsewhere}>
              Pick another way
            </Button>
          </div>
        </form>
      )}
      {now?.is === 'going' && <Followed now={now} size="step" onStop={stop} />}
      {now?.is === 'ended' && !isRefused && (
        <Ended
          now={now}
          size="step"
          step="ai"
          on={{
            again,
            model: () => {
              way.current?.unpick();
              again();
            },
            edit: leave,
            elsewhere: onElsewhere,
          }}
        >
          {toFix?.(now.ending)}
        </Ended>
      )}
    </StepPage>
  );
}
