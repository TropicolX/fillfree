import { useId, type ReactNode } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { ChatGptButton } from '../../ui/components/ChatGptButton';
import { ClaudeButton } from '../../ui/components/ClaudeButton';
import { NeedsInternet } from '../../ui/components/Offline';
import { OpenRouterLogo } from '../../ui/components/OpenRouterLogo';
import { MoreInfo } from '../onboarding/MoreInfo';
import styles from './ways-in.module.css';

/** One way in: the question that says who it's for, what it costs, and its button beside them. */
function WayIn({
  title,
  line,
  inUse,
  children,
}: {
  title: string;
  line: ReactNode;
  /** Once connected, how it's in use, in the button's place. */
  inUse: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles['way']} role="group" aria-labelledby={id}>
      <div className={styles['words']}>
        <h2 id={id}>{title}</h2>
        <div className={styles['line']}>{line}</div>
      </div>
      {inUse === undefined ? (
        children
      ) : (
        <p className={styles['inUse']}>
          <Highlighter size="label">Connected</Highlighter> {inUse}
        </p>
      )}
    </div>
  );
}

/**
 * The first ways to give fillfree an AI (DESIGN.md section 7, "Pick your AI"): one panel, a question
 * a row, and the button of the company it's about beside each. What's sent and where it goes is on
 * the row before anything is sent, with the longer answer a press away.
 */
export function WaysIn({
  isPlain = false,
  hasPlan,
  hasClaude,
  hasFree,
  onChatGpt,
  onClaude,
  onOpenRouter,
}: {
  /** With no panel of its own, where it's on one already, as in the side panel. */
  isPlain?: boolean;
  /** Whether their ChatGPT plan is connected, their Claude plan, and OpenRouter's free models. */
  hasPlan: boolean;
  hasClaude: boolean;
  hasFree: boolean;
  onChatGpt: () => void;
  /** Left out where this build doesn't offer it. */
  onClaude: (() => void) | undefined;
  onOpenRouter: () => void;
}) {
  return (
    <NeedsInternet alone>
      <div className={styles['ways']} data-plain={isPlain || undefined}>
        <WayIn
          title={hasPlan ? 'Your ChatGPT plan' : 'Paying for ChatGPT?'}
          line={
            <>
              Your Plus or Pro plan. It counts toward your limits.{' '}
              <MoreInfo label="How this works">
                fillfree signs in with your ChatGPT account, so what it sends goes to OpenAI and
                counts toward your plan’s usage limits. You can see and manage that usage in your
                ChatGPT settings. fillfree sends your AI only what a question needs.
              </MoreInfo>
            </>
          }
          inUse={hasPlan ? 'on your ChatGPT plan' : undefined}
        >
          <ChatGptButton onPress={onChatGpt} />
        </WayIn>
        {onClaude !== undefined && (
          <WayIn
            title={hasClaude ? 'Your Claude plan' : 'Paying for Claude?'}
            line={
              <>
                Your Pro or Max plan, through Claude’s app.{' '}
                <MoreInfo label="How this works">
                  You add one small file to Claude’s app on this computer, and Claude writes for
                  fillfree while it’s open. What fillfree asks goes to Anthropic and counts toward
                  your plan’s limits. fillfree sends your AI only what a question needs.
                </MoreInfo>
              </>
            }
            inUse={hasClaude ? 'on your Claude plan' : undefined}
          >
            <ClaudeButton onPress={onClaude} />
          </WayIn>
        )}
        <WayIn
          title={hasFree ? 'Free AI with OpenRouter' : 'Not paying?'}
          line={
            <>
              Free models, no card. They may keep what you send.{' '}
              <MoreInfo label="How this works">
                OpenRouter is free to join. It passes free requests to the AI companies your
                OpenRouter privacy settings allow, and some of them keep what they’re sent, or learn
                from it. fillfree sends your AI only what a question needs.
              </MoreInfo>
            </>
          }
          inUse={hasFree ? 'using its free models' : undefined}
        >
          <Button variant="primary" onPress={onOpenRouter}>
            <OpenRouterLogo />
            Connect OpenRouter
          </Button>
        </WayIn>
      </div>
    </NeedsInternet>
  );
}
