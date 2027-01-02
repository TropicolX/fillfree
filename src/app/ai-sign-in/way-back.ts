import { pastedKey } from '../../ai/change-key';
import type { Connection } from '../../ai/connection';
import { chatGptWayIn } from './chatgpt';
import { claudeWayIn } from './claude';
import { openRouterWayIn } from './openrouter';
import type { WayIn } from './way-in';

/** Going in again to an AI that's signed in to on its company's page, or is in Claude's own app. */
export const signInTo = ({ kind }: Pick<Connection, 'kind'>): WayIn =>
  kind === 'chatgpt' ? chatGptWayIn() : kind === 'desktop' ? claudeWayIn() : openRouterWayIn();

/** The way back to an AI that's signed out, or none where it's a key that has to be pasted. */
export const wayBackTo = (connection: Connection): WayIn | undefined =>
  pastedKey(connection) === 'never' ? signInTo(connection) : undefined;
