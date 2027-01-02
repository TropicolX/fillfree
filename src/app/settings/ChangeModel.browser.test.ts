import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { OfferedModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import { SiteAccessDenied } from '../../ai/sites';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { MODEL_FIRST } from '../onboarding/connect-first';
import { ChangeModel, type ModelChange } from './ChangeModel';
import { expectReportIt } from '../../errors/report-it.fixture';

/*
 * Settings' "Change model" on its own, as a person uses it: the provider's models, one chosen,
 * tried, and handed back only once it answers.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const connection = (id: string, kind: Connection['kind'], model: string): Connection => ({
  id,
  kind,
  model,
  capabilities: DEFAULT_CAPABILITIES[kind],
});

const SOL: OfferedModel = { id: 'gpt-sol', name: 'Sol' };
const LUNA: OfferedModel = { id: 'gpt-luna', name: 'Luna' };

/**
 * The dialog, open for `changing`, over a stand-in for the AI layer: `models` lists and `change`
 * tries. It closes as settings closes it, and what it was asked and what it handed back are kept.
 */
function show(
  changing: Connection,
  {
    models = () => Promise.resolve([SOL, LUNA]),
    change = (changed, model) => Promise.resolve({ ...changed, model: model.id }),
    limit = 60_000,
  }: Partial<ModelChange> & { limit?: number } = {},
) {
  const seen = {
    tried: [] as { model: OfferedModel; signal: AbortSignal }[],
    changed: [] as [Connection, OfferedModel][],
    closed: 0,
  };
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  // Asked for as settings asks, in the press that opens it.
  const listing = models(changing);
  listing.catch(() => undefined);
  const render = (isOpen: boolean) => {
    flushSync(() => {
      shown.render(
        createElement(ChangeModel, {
          connection: changing,
          listing,
          isOpen,
          models,
          change: (asked: Connection, model: OfferedModel, signal: AbortSignal) => {
            seen.tried.push({ model, signal });
            return change(asked, model, signal);
          },
          limit,
          onChanged: (changed: Connection, model: OfferedModel) => {
            seen.changed.push([changed, model]);
            render(false);
          },
          onClose: () => {
            seen.closed += 1;
            render(false);
          },
        }),
      );
    });
  };
  render(true);
  return seen;
}

const dialog = () => page.getByRole('dialog', { name: 'Change the model' });
const model = () => dialog().getByRole('button', { name: /Model/ });
const choose = async (name: string) => {
  await userEvent.click(model());
  await userEvent.click(page.getByRole('option', { name }));
};
const use = () => userEvent.click(dialog().getByRole('button', { name: 'Test and use it' }));

describe('settings’ “Change model”', () => {
  it('lists the provider’s models with the one in use chosen, and hands back another once it answers', async () => {
    const openai = connection('openai', 'openai', 'gpt-sol');
    const seen = show(openai);

    await expect.element(dialog()).toMatchTextContent(/Your OpenAI key/);
    await expect.element(dialog()).toMatchTextContent(/The model gpt-sol/);
    // The one in use is chosen to start with, so they see where they are.
    await expect.element(model()).toMatchTextContent(/Sol/);
    await choose('Luna');
    await use();

    await expect.element(dialog()).not.toBeInTheDocument();
    expect(seen.tried.map(({ model: tried }) => tried.id)).toEqual(['gpt-luna']);
    expect(seen.changed).toEqual([[{ ...openai, model: 'gpt-luna' }, LUNA]]);
  });

  it('says what happened when the model doesn’t answer, and hands nothing back', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      change: () => Promise.reject(new ProviderError('model-not-found', 'No such model.')),
    });
    await choose('Luna');
    await use();

    // The AI layer's words send them "to settings", which is where they are.
    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('OpenAI doesn’t have that model. Choose another one.');
    await expectReportIt('E213', 'settings');
    expect(seen.changed).toEqual([]);
    // In the error colour, as an error's line is in any dialog.
    const errorColour = document.createElement('span');
    errorColour.style.color = 'var(--error-text)';
    document.body.append(errorColour);
    expect(getComputedStyle(dialog().getByRole('alert').element()).color).toBe(
      getComputedStyle(errorColour).color,
    );
    // Choosing another clears what the last try said.
    await choose('Sol');
    expect(dialog().getByRole('alert').elements()).toHaveLength(0);
  });

  it('with one model listed, a failed try doesn’t say to choose another', async () => {
    show(connection('ollama', 'ollama', 'llama-local'), {
      models: () => Promise.resolve([{ id: 'llama-local', name: 'llama-local' }]),
      change: () => Promise.reject(new ProviderError('model-not-found', 'No such model.')),
    });
    await use();

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('Ollama doesn’t have that model. Try again in a moment.');
  });

  it('says so when the list can’t be got, and gets it on “Try again”', async () => {
    let asked = 0;
    show(connection('ollama', 'ollama', 'llama-local'), {
      models: () => {
        asked += 1;
        return asked === 1
          ? Promise.reject(new ProviderError('network', 'Failed to fetch'))
          : Promise.resolve([{ id: 'llama-local', name: 'llama-local' }]);
      },
    });

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t reach Ollama. Check that Ollama is running, then try again.',
      );
    await expectReportIt('E209', 'settings');
    expect(dialog().getByRole('button', { name: 'Test and use it' }).elements()).toHaveLength(0);
    await userEvent.click(dialog().getByRole('button', { name: 'Try again' }));
    await expect.element(model()).toMatchTextContent(/llama-local/);
  });

  it('when the list is refused, says to try again, never the row’s advice', async () => {
    show(connection('openai', 'openai', 'gpt-sol'), {
      models: () => Promise.reject(new ProviderError('bad-request', 'Bad request')),
    });

    // No list means nothing to choose from, and the row's "Change" is behind this dialog.
    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('OpenAI couldn’t handle that request. Try again in a moment.');
  });

  it('says so when the browser wasn’t allowed on the provider’s site, and asks again on “Try again”', async () => {
    let asked = 0;
    show(connection('openai', 'openai', 'gpt-sol'), {
      models: () => {
        asked += 1;
        return asked === 1
          ? Promise.reject(new SiteAccessDenied(['https://api.openai.com/*']))
          : Promise.resolve([SOL, LUNA]);
      },
    });

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent(
        'fillfree can’t reach OpenAI yet. Your browser asks before fillfree talks to api.openai.com. Try again, and choose Allow.',
      );
    // The list was asked for once, as the dialog was opened, and not again by itself.
    expect(asked).toBe(1);
    await userEvent.click(dialog().getByRole('button', { name: 'Try again' }));
    await expect.element(model()).toMatchTextContent(/Sol/);
    expect(asked).toBe(2);
  });

  it('with a model the provider no longer lists, none is chosen, and a try says to pick one', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-retired'));

    await expect.element(model()).toMatchTextContent(/Choose one/);
    await userEvent.click(dialog().getByRole('button', { name: 'Test and use it' }));
    await expect.element(dialog().getByText(MODEL_FIRST)).toBeVisible();
    await expect.element(model()).toHaveFocus();
    expect(seen.tried).toEqual([]);
    await choose('Sol');
    await expect.element(dialog().getByText(MODEL_FIRST)).not.toBeInTheDocument();
  });

  it('says when the provider has no models to choose from', async () => {
    show(connection('lm-studio', 'lm-studio', 'llama-local'), {
      models: () => Promise.resolve([]),
    });

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('LM Studio has no models to choose from right now.');
    await expect.element(dialog().getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('closing it stops a try under way, and hands nothing back', async () => {
    const never = Promise.withResolvers<Connection>();
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      change: () => never.promise,
    });
    await choose('Luna');
    await use();
    await expect.element(dialog().getByText('Try Luna', { exact: true })).toBeVisible();

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(seen.tried[0]?.signal.aborted).toBe(true);
    expect(seen.closed).toBe(1);
    expect(seen.changed).toEqual([]);
  });

  it('follows the try where the list was, and has the same one chosen on “Stop”', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      change: () => new Promise(() => undefined),
    });
    await choose('Luna');
    await use();
    await expect.element(dialog().getByRole('listitem')).toMatchTextContent(/^Try Luna/);
    await expect
      .element(dialog().getByRole('status'))
      .toHaveTextContent(
        'Try Luna. One small question to your OpenAI key. Nothing changes until it answers.',
      );
    await expect.element(dialog().getByRole('button')).toHaveTextContent('Stop');
    await userEvent.click(dialog().getByRole('button'));

    await expect.element(model()).toMatchTextContent(/Luna/);
    await expect.element(dialog().getByRole('button', { name: 'Test and use it' })).toHaveFocus();
    await expect.element(dialog().getByRole('status')).toHaveTextContent('Stopped.');
    expect(seen.tried[0]?.signal.aborted).toBe(true);
    expect([seen.changed, seen.closed]).toEqual([[], 0]);
  });

  it('a try that answers after it’s closed hands nothing back', async () => {
    const answer = Promise.withResolvers<Connection>();
    const openai = connection('openai', 'openai', 'gpt-sol');
    // A stand-in that pays no heed to the signal, as the worst caller would.
    const seen = show(openai, { change: () => answer.promise });
    await choose('Luna');
    await use();
    await expect.element(dialog().getByText('Try Luna', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(dialog()).not.toBeInTheDocument();

    answer.resolve({ ...openai, model: 'gpt-luna' });
    await answer.promise;
    await new Promise((settled) => setTimeout(settled, 0));
    expect(seen.changed).toEqual([]);
  });

  it('gives up on a model that never answers, and says so', async () => {
    show(connection('ollama', 'ollama', 'llama-local'), {
      models: () => Promise.resolve([{ id: 'llama-big', name: 'llama-big' }]),
      change: (_, __, signal) =>
        new Promise<Connection>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(signal.reason as Error);
          });
        }),
      limit: 50,
    });
    await choose('llama-big');
    await use();

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('Ollama didn’t answer within a minute. Try again in a moment.');
  });

  it('says the free connection lists only free models', async () => {
    show(connection('openrouter-free', 'openrouter', 'lark/eight:free'), {
      models: () => Promise.resolve([{ id: 'lark/eight:free', name: 'Lark 8' }]),
    });

    await expect
      .element(dialog())
      .toMatchTextContent(/Only the free models your OpenRouter account can use\./);
  });
});
