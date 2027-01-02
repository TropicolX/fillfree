import { useEffect, useState } from 'react';
import {
  browserLanguageModel,
  chromeAiStatus,
  type Availability,
} from '../../ai/adapters/chrome-ai';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Value } from '../../ui/components/OneForYou';
import { Waiting } from '../../ui/components/Waiting';
import { Whole } from '../../ui/components/Whole';
import { MoreInfo } from './MoreInfo';

type Status = Availability | 'unsupported' | 'checking';

const TITLE = 'Chrome’s built-in AI';
const LINE = 'Free, on this computer, for small tasks.';

/**
 * Chrome's built-in AI, among the other ways in (SPEC 2.3, provider 3, and 4.1's detection): what
 * fillfree found on this computer, said plainly, with what it needs a press away when it can't
 * run; or the press that downloads it and tries it. It's a bonus: fillfree gives it only small
 * tasks.
 */
export function ChromeAiCard({
  connected,
  onUse,
}: {
  connected: boolean;
  /** Call it straight from the press: Chrome only starts a download while handling one. */
  onUse: (isHere: boolean) => void;
}) {
  const [status, setStatus] = useState<Status>('checking');
  useEffect(() => {
    let shown = true;
    void chromeAiStatus(browserLanguageModel()).then((found) => {
      if (shown) setStatus(found);
    });
    return () => {
      shown = false;
    };
  }, []);

  if (connected) {
    return (
      <ConnectCard small title={TITLE} line={LINE} look="connected" inUse="on this computer" />
    );
  }
  if (status === 'unsupported') {
    return (
      <ConnectCard
        small
        title={TITLE}
        look="unavailable"
        line={
          <>
            It’s only in Google Chrome. fillfree checked for you.{' '}
            <MoreInfo label="Where it runs">
              Google Chrome 138 or later, on Windows, macOS, Linux or a Chromebook Plus. Chrome on
              phones doesn’t have it, Microsoft Edge has only a preview behind a flag, and Firefox
              has none.
            </MoreInfo>
          </>
        }
      />
    );
  }
  if (status === 'unavailable') {
    return (
      <ConnectCard
        small
        title={TITLE}
        look="unavailable"
        line={
          <>
            This computer can’t run it. fillfree checked for you.{' '}
            <MoreInfo label="What it needs">
              Windows 10 or 11, macOS 13 or later, Linux or a Chromebook Plus; 22 GB free on the
              drive with your Chrome profile; and a graphics card with over 4 GB of memory, or 16 GB
              of RAM and 4 CPU cores. <Whole>On-device</Whole> AI has to be on in Chrome’s settings,
              under AI innovations, and the first download needs an unmetered connection.{' '}
              <Value>chrome://on-device-internals</Value> shows where this computer stands.
            </MoreInfo>
          </>
        }
      />
    );
  }
  if (status === 'checking') {
    return (
      <ConnectCard
        small
        title={TITLE}
        line={LINE}
        action={<Waiting>Checking this computer</Waiting>}
      />
    );
  }
  const isHere = status === 'available';
  return (
    <ConnectCard
      small
      title={TITLE}
      line={isHere ? LINE : `${LINE} Chrome downloads it to this computer once.`}
      action={
        <Button
          variant="secondary"
          onPress={() => {
            onUse(isHere);
          }}
        >
          {isHere ? 'Use it' : status === 'downloadable' ? 'Download it' : 'Follow the download'}
        </Button>
      }
    />
  );
}
