import type { ProviderKind } from '../../ai/providers';
import { ChatGptButton } from '../../ui/components/ChatGptButton';
import { ClaudeButton } from '../../ui/components/ClaudeButton';

/** The ones gone back to by the button they were first connected with, as their company's own. */
export const OWN_BUTTON: Partial<Record<ProviderKind, typeof ChatGptButton>> = {
  chatgpt: ChatGptButton,
  desktop: ClaudeButton,
};
