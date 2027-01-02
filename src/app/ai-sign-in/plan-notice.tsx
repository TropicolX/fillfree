import { type ReactNode, useState } from 'react';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { ChatGptLogo } from '../../ui/components/ChatGptButton';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import styles from './plan-notice.module.css';

/**
 * OpenAI's "You're using your ChatGPT plan", once, as its guidelines ask: after the first sign-in,
 * `before` whatever they go on to.
 */
export function usePlanNotice(settings: Pick<SettingsRepository, 'get' | 'set'>): {
  isOpen: boolean;
  before: (goOn: () => void) => void;
  notice: ReactNode;
} {
  const [next, setNext] = useState<() => void>();
  const before = (goOn: () => void) => {
    void settings
      .get('chatGptPlanNoticeShown')
      .catch(() => true)
      .then((shown) => {
        if (shown) goOn();
        else setNext(() => goOn);
      });
  };
  const noticed = () => {
    setNext(undefined);
    void settings
      .set('chatGptPlanNoticeShown', true)
      .catch(() => undefined)
      .then(next);
  };
  const isOpen = next !== undefined;
  const notice = (
    <Dialog
      title="You’re using your ChatGPT plan"
      mark={<ChatGptLogo className={styles['mark']} />}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) noticed();
      }}
      dismissable={false}
    >
      <p>
        fillfree’s AI requests now use your ChatGPT plan. You can see and manage that usage in your
        ChatGPT settings.
      </p>
      <OverlayActions>
        <Button variant="primary" onPress={noticed}>
          Got it
        </Button>
      </OverlayActions>
    </Dialog>
  );
  return { isOpen, before, notice };
}
