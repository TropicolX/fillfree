import { useEffect, useRef, useState } from 'react';
import type { NoRoute } from '../../ai/router';
import { CHATGPT_CONNECTION_ID } from '../../ai/chatgpt/connect';
import { isOffered } from '../../ai/desktop/offered';
import { DESKTOP_ID } from '../../ai/desktop/pair';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Told } from '../../ui/components/Told';
import { chatGptWayIn } from '../ai-sign-in/chatgpt';
import { claudeWayIn } from '../ai-sign-in/claude';
import { Ended, Followed } from '../ai-sign-in/Followed';
import { putInUse } from '../ai-sign-in/in-use';
import { openRouterWayIn } from '../ai-sign-in/openrouter';
import { OWN_BUTTON } from '../ai-sign-in/own-button';
import { usePlanNotice } from '../ai-sign-in/plan-notice';
import { useHandOver } from '../ai-sign-in/use-hand-over';
import { useWayIn } from '../ai-sign-in/use-way-in';
import { wayBackTo } from '../ai-sign-in/way-back';
import type { WayIn } from '../ai-sign-in/way-in';
import { WaysIn } from '../ai-sign-in/WaysIn';
import styles from './connect-here.module.css';
import { PanelFooter } from './PanelFooter';

/** What the panel connects an AI with. */
export interface Connecting {
  connections: Pick<Connections, 'list' | 'save' | 'connected' | 'signedOut' | 'makeDefault'>;
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  /** Opens setup's AI step, with the other ways in. */
  openOthers: () => void;
  /** Opens Settings at their AIs, where a key is pasted again. */
  openTheirs: () => void;
  /** The ways in, which a test has its own of. */
  ways?: {
    chatGpt: () => WayIn;
    claude: () => WayIn;
    openRouter: () => WayIn;
    backTo: (connection: Connection) => WayIn | undefined;
  };
}

const WAYS = {
  ...{ chatGpt: chatGptWayIn, claude: claudeWayIn, openRouter: openRouterWayIn },
  backTo: wayBackTo,
};

/** Their AIs as they stand: the ones here, and the one to connect again. */
interface Theirs {
  here: readonly Connection[];
  signedOut: Connection | undefined;
}

/**
 * An AI connected in the panel, where a run had none to go on with (DESIGN.md section 7, "An AI
 * connected, followed"): the ways in, or the way back to the one that's signed out, followed
 * from its press where it was pressed. Once it has answered, what they'd asked for goes on.
 */
export function ConnectHere({
  why,
  connecting: { connections, settings, openOthers, openTheirs, ways = WAYS },
  onConnected,
  onWithout,
}: {
  why: NoRoute;
  connecting: Connecting;
  onConnected: () => void;
  /** Back to the form, which fillfree fills without one. */
  onWithout: () => void;
}) {
  const [theirs, setTheirs] = useState<Theirs>();
  useEffect(() => {
    let isHere = true;
    void Promise.all([connections.connected(), connections.signedOut()])
      // Unread, there's still a way to connect one.
      .catch(() => [[], undefined] as const)
      .then(([here, signedOut]) => {
        if (isHere) setTheirs({ here, signedOut });
      });
    return () => {
      isHere = false;
    };
  }, [connections]);
  const [said, setSaid] = useState('');
  /** It has answered: what they'd asked for goes on, and there's nothing left to press. */
  const [hasAnswered, setAnswered] = useState(false);
  const plan = usePlanNotice(settings);
  const { now, start, stop, leave } = useWayIn({
    ...{ connections, say: setSaid },
    onConnected: (made) => {
      if (made.waits !== undefined) return;
      setAnswered(true);
      const isTheirs = made.connection.id === theirs?.signedOut?.id;
      void (isTheirs ? Promise.resolve() : putInUse(connections, made)).then(() => {
        if (made.connection.id === CHATGPT_CONNECTION_ID) plan.before(onConnected);
        else onConnected();
      });
    },
  });
  const part = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  useHandOver(now, part, back);

  const signedOut = why === 'signed-out' ? theirs?.signedOut : undefined;
  const Own = signedOut && OWN_BUTTON[signedOut.kind];
  const again = (connection: Connection) => {
    const way = ways.backTo(connection);
    if (way === undefined) openTheirs();
    else start(way);
  };
  const free = () => {
    start(ways.openRouter());
  };
  /** Nothing's going on, and nothing said of how it ended has its own way back to the form. */
  const isLeftToThem = !hasAnswered && (now === undefined || (now.is === 'ended' && !now.isKept));
  const choices =
    signedOut === undefined ? (
      <WaysIn
        isPlain
        hasPlan={theirs?.here.some(({ id }) => id === CHATGPT_CONNECTION_ID) === true}
        hasClaude={theirs?.here.some(({ id }) => id === DESKTOP_ID) === true}
        hasFree={theirs?.here.some(({ id }) => id === FREE_CONNECTION_ID) === true}
        onChatGpt={() => {
          start(ways.chatGpt());
        }}
        onClaude={
          isOffered()
            ? () => {
                start(ways.claude());
              }
            : undefined
        }
        onOpenRouter={free}
      />
    ) : (
      <NeedsInternet alone>
        {Own !== undefined ? (
          <Own
            onPress={() => {
              again(signedOut);
            }}
          />
        ) : (
          <Button
            variant="primary"
            onPress={() => {
              again(signedOut);
            }}
          >
            Connect your AI again
          </Button>
        )}
      </NeedsInternet>
    );
  return (
    <>
      <div ref={part} className={styles['connect']}>
        {now?.is === 'going' && <Followed now={now} size="row" onStop={stop} />}
        {now?.is === 'ended' && (
          <Ended
            now={now}
            size="row"
            step="form"
            on={{
              again: () => {
                start(now.way);
              },
              account: () => {
                start(now.way);
              },
              free,
              elsewhere: leave,
              'go-on': onWithout,
            }}
          />
        )}
        {now === undefined && !hasAnswered && theirs !== undefined && (
          <>
            {choices}
            <Button variant="link" onPress={openOthers}>
              Other ways
            </Button>
          </>
        )}
      </div>
      {plan.notice}
      {said !== '' && <Told key={said}>{said}</Told>}
      {isLeftToThem && (
        <PanelFooter pinned>
          <Button
            ref={back}
            variant="secondary"
            onPress={() => {
              // One of theirs they've signed in to again is theirs to keep.
              if (signedOut === undefined) leave();
              onWithout();
            }}
          >
            Back to the form
          </Button>
        </PanelFooter>
      )}
    </>
  );
}
