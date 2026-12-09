import { chatGptModels } from '../../ai/adapters/chatgpt';
import { SignInError } from '../../ai/chatgpt/authorize';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { chatGptProvider } from '../../ai/chatgpt/provider';
import { ProviderError } from '../../ai/errors';

/*
 * A page for end-to-end tests of flows apart from their screens, such as signing in with ChatGPT.
 * Release builds leave it out, as they do the gallery.
 */

const account = chatGptAccount();
const show = (text: string) => {
  const status = document.getElementById('status');
  if (status) status.textContent = text;
};
const why = (error: unknown) =>
  error instanceof SignInError
    ? error.reason
    : error instanceof ProviderError
      ? error.kind
      : String(error);

/** Asks the account's first model for a streamed answer, as a feature would. */
async function ask(): Promise<string> {
  const [model] = await chatGptModels((rejected) => account.accessToken(rejected));
  if (model === undefined) return 'no models';
  const provider = chatGptProvider(account, {
    id: 'chatgpt',
    model: model.slug,
    capabilities: { strong: true, structured: true, streaming: true, contextTokens: 400_000 },
  });
  let text = '';
  for await (const event of provider.stream({ messages: [{ role: 'user', content: 'Hi' }] })) {
    if (event.type === 'text') text += event.text;
  }
  return `${model.name} answered: ${text}`;
}

document.getElementById('sign-in')?.addEventListener('click', () => {
  account.signIn().then(
    (identity) => {
      show(`signed in as ${identity.email ?? identity.subject}`);
    },
    (error: unknown) => {
      show(`not signed in: ${why(error)}`);
    },
  );
});

document.getElementById('ask')?.addEventListener('click', () => {
  ask().then(show, (error: unknown) => {
    show(`not answered: ${why(error)}`);
  });
});

document.getElementById('sign-out')?.addEventListener('click', () => {
  void account.signOut().then(({ confirmed }) => {
    show(confirmed ? 'signed out' : 'signed out, not confirmed by OpenAI');
  });
});
