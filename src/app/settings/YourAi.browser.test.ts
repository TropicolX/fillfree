import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ProviderError } from '../../ai/errors';
import { SiteAccessDenied } from '../../ai/sites';
import { connection, show, unmount } from './your-ai.fixture';
import { answeredIn } from './YourAi';
import { expectReportIt } from '../../errors/report-it.fixture';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';

/* Settings' "Your AI" on its own, with a stand-in for the person's connections. */

afterEach(() => {
  unmount();
  backOnline();
});

const rows = () => page.getByRole('listitem');

describe('settings’ “Your AI”', () => {
  it('lists every AI connected, by name and model, the one in use marked', async () => {
    show(
      [
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
        connection('chatgpt', 'chatgpt', 'gpt-sol'),
      ],
      'chatgpt',
    );
    await expect.element(rows().first()).toMatchTextContent(/^Free AI with OpenRouter/);
    expect(rows().first().element().textContent).toContain('The model heron/lark-70b:free');
    expect(rows().first().element().textContent).toContain('Use this one');
    expect(rows().nth(1).element().textContent).toContain('Your ChatGPT plan');
    expect(rows().nth(1).element().textContent).toContain('In use');
  });

  it('switches with “Use this one”, says so, and puts focus on the one now in use', async () => {
    show([
      connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
      connection('ollama', 'ollama', 'llama-local'),
    ]);
    // With no choice made, the first is in use.
    await expect.element(rows().first()).toMatchTextContent(/In use$/);
    await userEvent.click(rows().nth(1).getByRole('button', { name: 'Use this one' }));
    await expect.element(rows().nth(1)).toMatchTextContent(/In use$/);
    expect(rows().first().element().textContent).toContain('Use this one');
    await expect.element(page.getByRole('status')).toHaveTextContent('fillfree uses Ollama now.');
    expect(document.activeElement?.textContent).toBe('Ollama');
  });

  it('says under its row where it couldn’t switch, with its code, and keeps the one in use', async () => {
    let tries = 0;
    show(
      [
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
        connection('ollama', 'ollama', 'llama-local'),
      ],
      undefined,
      {
        switching: () => {
          tries += 1;
          if (tries === 1) throw new Error('IndexedDB closed');
        },
      },
    );
    await userEvent.click(rows().nth(1).getByRole('button', { name: 'Use this one' }));
    await expect
      .element(rows().nth(1).getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t switch. Try again.');
    await expectReportIt('E115', 'settings');
    await expect.element(rows().first()).toMatchTextContent(/In use$/);
    // Trying again from there works, and the words go.
    await userEvent.click(rows().nth(1).getByRole('button', { name: 'Use this one' }));
    await expect.element(rows().nth(1)).toMatchTextContent(/In use$/);
    expect(page.getByRole('alert').all()).toHaveLength(0);
  });

  it('keeps the place of what there is to do with one until the list is read', async () => {
    const toDo = page.getByText('Check that it works, or choose another.');
    const lead = () => document.querySelector('p')?.getBoundingClientRect().height;
    show([connection('ollama', 'ollama', 'llama-local')]);
    expect(toDo.element().checkVisibility({ visibilityProperty: true })).toBe(false);
    const held = lead();
    await expect.element(toDo).toBeVisible();
    expect(lead()).toBe(held);
    unmount();

    // Never seen where there's none to do it with, nor where that can't be told.
    show([]);
    expect(toDo.element().checkVisibility({ visibilityProperty: true })).toBe(false);
    await expect.element(page.getByRole('button', { name: 'Connect an AI' })).toBeVisible();
    expect(toDo.all()).toHaveLength(0);
    unmount();
    show([connection('ollama', 'ollama', 'llama-local')], undefined, { reads: 0 });
    await expect.element(page.getByRole('alert')).toBeVisible();
    expect(toDo.all()).toHaveLength(0);
  });

  it('says when it couldn’t read the connections, not that there are none', async () => {
    show([connection('ollama', 'ollama', 'llama-local')], undefined, { reads: 0 });
    await expect
      .element(page.getByText('fillfree couldn’t read your AI.', { exact: false }))
      .toHaveTextContent('fillfree couldn’t read your AI.');
    await expectReportIt('E114', 'settings');
    expect(document.body.textContent).not.toContain('No AI connected');
  });

  it('a switch that was saved says so, even if the list then can’t be read back', async () => {
    show(
      [
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
        connection('ollama', 'ollama', 'llama-local'),
      ],
      undefined,
      { reads: 1 },
    );
    await expect.element(rows().first()).toMatchTextContent(/In use$/);
    await userEvent.click(rows().nth(1).getByRole('button', { name: 'Use this one' }));
    await expect.element(rows().nth(1)).toMatchTextContent(/In use$/);
    await expect.element(page.getByRole('status')).toHaveTextContent('fillfree uses Ollama now.');
  });

  it('says with no connection that one needs it, under its row, which stays as it was', async () => {
    show([
      connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
      connection('ollama', 'ollama', 'llama-local'),
    ]);
    const name = page.getByText('Free AI with OpenRouter', { exact: true });
    await expect.element(name).toBeVisible();
    const boxOf = (element: Element) => element.getBoundingClientRect();
    const wide = () => boxOf(name.element().parentElement ?? document.body).width;
    const test = () => boxOf(rows().first().getByRole('button', { name: 'Test it' }).element());
    const before = { wide: wide(), left: test().left };

    goOnline(false);

    // The one on this computer answers all the same.
    const line = page.getByText('This works once you’re back online.');
    await expect.element(line).toBeVisible();
    expect(line.all()).toHaveLength(1);
    expect(rows().first().element().contains(line.element())).toBe(true);
    expect({ wide: wide(), left: test().left }).toEqual(before);
    expect(boxOf(line.element()).top).toBeGreaterThanOrEqual(test().bottom);
  });

  it('“Test it” says it’s testing, then that the AI answered, and how fast', async () => {
    const answered = Promise.withResolvers<undefined>();
    show([connection('ollama', 'ollama', 'llama-local')], undefined, {
      test: () => answered.promise,
    });
    await userEvent.click(page.getByRole('button', { name: 'Test it' }));
    await expect.element(page.getByRole('button', { name: 'Testing' })).toBeVisible();
    answered.resolve(undefined);
    await expect.element(rows().first()).toMatchTextContent(/It answered in under a second\./);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Ollama: It answered in under a second.');
  });

  it('“Test it” says what went wrong in words, and what to do', async () => {
    show(
      [{ ...connection('ollama', 'ollama', 'llama-local'), baseUrl: 'http://localhost:11434' }],
      undefined,
      { test: () => Promise.reject(new ProviderError('network', 'connection refused')) },
    );
    await userEvent.click(page.getByRole('button', { name: 'Test it' }));
    const said =
      'fillfree couldn’t reach Ollama at localhost:11434. Check that Ollama is running, then try again.';
    await expect.poll(() => rows().first().element().textContent).toContain(said);
    await expect.element(page.getByRole('status')).toHaveTextContent(`Ollama: ${said}`);
  });

  it('“Test it” gives up on an AI that never answers, says so, and can be pressed again', async () => {
    let asked = 0;
    show([connection('ollama', 'ollama', 'llama-local')], undefined, {
      // Takes the question and never answers, until the request is stopped.
      test: (_connection, signal) => {
        asked += 1;
        return new Promise((_answer, fail) => {
          signal.addEventListener('abort', () => {
            fail(new DOMException('The operation timed out.', 'TimeoutError'));
          });
        });
      },
      limit: 50,
    });
    await userEvent.click(page.getByRole('button', { name: 'Test it' }));
    const said = 'Ollama didn’t answer within a minute. Try again in a moment.';
    await expect.poll(() => rows().first().element().textContent).toContain(said);
    await userEvent.click(page.getByRole('button', { name: 'Test it' }));
    expect(asked).toBe(2);
  });

  it('“Remove” asks first, naming it and what fillfree will use instead, and “Cancel” keeps it', async () => {
    const { removed } = show(
      [
        connection('gemini', 'gemini', 'gemini-fixture'),
        connection('ollama', 'ollama', 'llama-local'),
      ],
      'gemini',
    );
    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    const dialog = page.getByRole('dialog', { name: 'Remove this AI?' });
    await expect.element(dialog).toBeVisible();
    // Focus is on the dialog, not on "Remove": Enter straight after opening it removes nothing.
    await userEvent.keyboard('{Enter}');
    expect(removed).toEqual([]);
    const said = dialog.element().textContent;
    expect(said).toContain('Your Gemini key');
    expect(said).toContain('The model gemini-fixture');
    expect(said).toContain('fillfree forgets it and deletes its key from this computer.');
    expect(said).toContain('fillfree will use Ollama instead.');
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(removed).toEqual([]);
    expect(rows().all()).toHaveLength(2);
  });

  it('removes it once confirmed, says what fillfree uses now, and puts focus on the title', async () => {
    const { removed } = show(
      [
        connection('gemini', 'gemini', 'gemini-fixture'),
        connection('openai', 'openai', 'gpt-fixture'),
      ],
      'gemini',
    );
    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    const dialog = page.getByRole('dialog', { name: 'Remove this AI?' });
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(removed.map(({ id }) => id)).toEqual(['gemini']);
    await expect.element(rows().first()).toMatchTextContent(/^Your OpenAI key.*In use$/);
    expect(rows().all()).toHaveLength(1);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your Gemini key is removed. fillfree uses your OpenAI key now.');
    await expect.poll(() => document.activeElement?.textContent).toBe('Your AI');
  });

  it('removing one that isn’t in use changes nothing else, and the last one leaves what still works', async () => {
    show(
      [
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
        connection('ollama', 'ollama', 'llama-local'),
      ],
      'ollama',
    );
    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    const dialog = page.getByRole('dialog', { name: 'Remove this AI?' });
    await expect.element(dialog).toBeVisible();
    // The key Connect with OpenRouter made is the person's to delete, so it says where it is.
    expect(dialog.element().textContent).toContain(
      'fillfree forgets it and deletes its copy of the key. The key itself stays in your OpenRouter account, named “fillfree”, until you delete it there.',
    );
    expect(dialog.element().textContent).not.toContain('instead');
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Free AI with OpenRouter is removed.');
    await expect.element(rows().first()).toMatchTextContent(/^Ollama.*In use$/);

    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().textContent).toContain('fillfree forgets it. You can connect it');
    expect(dialog.element().textContent).toContain(
      'With no AI connected, fillfree still fills everything it knows and asks you the rest.',
    );
    // What there is to do with one is said only while there's one.
    const toDo = page.getByText('Check that it works, or choose another.', { exact: false });
    await expect.element(toDo).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    await expect.element(page.getByText('No AI connected.', { exact: false })).toBeVisible();
    expect(rows().all()).toHaveLength(0);
    await expect.element(toDo).not.toBeInTheDocument();
  });

  it('the ChatGPT plan’s is “Sign out”, and says it’s signed out once OpenAI confirms it', async () => {
    const { removed } = show([connection('chatgpt', 'chatgpt', 'gpt-sol')], 'chatgpt');
    await expect.element(rows().first()).toBeVisible();
    expect(rows().first().getByRole('button', { name: 'Remove' }).all()).toHaveLength(0);
    await userEvent.click(rows().first().getByRole('button', { name: 'Sign out' }));
    const dialog = page.getByRole('dialog', { name: 'Sign out of ChatGPT?' });
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().textContent).toContain(
      'fillfree signs out of your ChatGPT plan and forgets the sign-in.',
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Sign out' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Signed out of ChatGPT.');
    expect(removed.map(({ id }) => id)).toEqual(['chatgpt']);
    expect(page.getByText('didn’t confirm', { exact: false }).all()).toHaveLength(0);
  });

  it('a sign-out OpenAI didn’t confirm says so, in view and aloud, and never “signed out”', async () => {
    const { removed } = show(
      [
        connection('chatgpt', 'chatgpt', 'gpt-sol'),
        connection('gemini', 'gemini', 'gemini-fixture'),
      ],
      'chatgpt',
      { removal: () => false },
    );
    await userEvent.click(rows().first().getByRole('button', { name: 'Sign out' }));
    await userEvent.click(
      page.getByRole('dialog', { name: 'Sign out of ChatGPT?' }).getByRole('button', {
        name: 'Sign out',
      }),
    );
    const warning =
      'fillfree has forgotten your ChatGPT sign-in, but OpenAI didn’t confirm the sign-out. To be sure, end the session in your ChatGPT settings too.';
    // Heard: the status is what a screen reader announces, and focus has moved to the title.
    const status = page.getByRole('status');
    await expect.element(status).toHaveTextContent(`${warning} fillfree uses your Gemini key now.`);
    expect(status.element().textContent).not.toContain('Signed out');
    expect(removed.map(({ id }) => id)).toEqual(['chatgpt']);
    // Seen: the same words stay in view under the list, with their code.
    const said = page.getByText(warning, { exact: false }).all();
    expect(said).toHaveLength(2);
    await expect.element(page.getByText(warning, { exact: true })).toBeVisible();
    await expectReportIt('E220', 'settings');
  });

  it('says so in the dialog when it couldn’t be removed, and keeps it', async () => {
    let tries = 0;
    show([connection('gemini', 'gemini', 'gemini-fixture')], 'gemini', {
      removal: () => {
        tries += 1;
        if (tries === 1) throw new Error('IndexedDB closed');
        return true;
      },
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    const dialog = page.getByRole('dialog', { name: 'Remove this AI?' });
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t remove it. Try again.');
    await expectReportIt('E116', 'settings');
    // In the error colour: the dialog's own colour for its paragraphs doesn't take it over.
    const errorColour = document.createElement('span');
    errorColour.style.color = 'var(--error-text)';
    document.body.append(errorColour);
    expect(getComputedStyle(dialog.getByRole('alert').element()).color).toBe(
      getComputedStyle(errorColour).color,
    );
    expect(rows().all()).toHaveLength(1);
    // Trying again from there works.
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    await expect.element(page.getByText('No AI connected.', { exact: false })).toBeVisible();
  });

  it('a test still running on a connection is stopped when it’s removed', async () => {
    let stopped = false;
    show([connection('ollama', 'ollama', 'llama-local')], 'ollama', {
      test: (_, signal) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            stopped = true;
            reject(new DOMException('Stopped', 'AbortError'));
          });
        }),
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect.element(rows().first().getByRole('button', { name: 'Testing' })).toBeVisible();
    await userEvent.click(rows().first().getByRole('button', { name: 'Remove' }));
    await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Remove' }));
    await expect.element(page.getByText('No AI connected.', { exact: false })).toBeVisible();
    expect(stopped).toBe(true);
    // Nothing more is said about the one that's gone.
    await expect.element(page.getByRole('status')).toHaveTextContent('Ollama is removed.');
  });

  it('“Change”, beside the model, opens its dialog; the model kept shows on the row and is said', async () => {
    show([connection('ollama', 'ollama', 'llama-local')]);
    await expect.element(rows().first()).toMatchTextContent(/The model llama-local/);
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect.element(rows().first()).toMatchTextContent(/It answered/);

    // Named for what it changes, and whose.
    const change = rows().first().getByRole('button', { name: 'Change model' });
    await expect.element(change).toHaveAccessibleDescription('Ollama');
    await userEvent.click(change);
    const dialog = page.getByRole('dialog', { name: 'Change the model' });
    await userEvent.click(dialog.getByRole('button', { name: /Model/ }));
    await userEvent.click(page.getByRole('option', { name: 'llama-big' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Test and use it' }));

    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(rows().first()).toMatchTextContent(/The model llama-big/);
    await expect.element(rows().first()).toMatchTextContent(/Changed\. llama-big works\.$/);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Ollama: Changed. llama-big works.');
    // What the test said was about the model before.
    expect(rows().first().element().textContent).not.toContain('It answered');
  });

  it('asks for the models in the press on “Change”, once, so the browser can be asked for the site', async () => {
    // What the page was handling as the list was asked for: an event of the person's, or nothing.
    const during: (string | undefined)[] = [];
    show([connection('ollama', 'ollama', 'llama-local')], undefined, {
      models: () => {
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- the one way to see, from inside a call, whether an event is being handled: it's unset outside one.
        during.push(window.event?.type);
        return Promise.resolve([{ id: 'llama-local', name: 'llama-local' }]);
      },
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Change model' }));
    await expect.element(page.getByRole('dialog', { name: 'Change the model' })).toBeVisible();

    // In the press itself, not in something that ran after it, and not again as the dialog opened.
    expect(during).toEqual([expect.stringMatching(/^(pointerup|mouseup|click)$/)]);
  });

  it('when the browser wasn’t allowed on the site, “Test it” says so, and what to do', async () => {
    show([connection('ollama', 'ollama', 'llama-local')], undefined, {
      test: () => Promise.reject(new SiteAccessDenied(['http://localhost/*'])),
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /fillfree can’t reach Ollama yet\. Your browser asks before fillfree talks to localhost\. Try again, and choose Allow\.E501 · Report it$/,
      );
    await expectReportIt('E501', 'settings');
  });

  it('offers no model to change on Chrome’s built-in AI, which has one', async () => {
    show([
      connection('chrome-ai', 'chrome-ai', 'gemini-nano'),
      connection('ollama', 'ollama', 'llama-local'),
    ]);
    await expect.element(rows().first()).toMatchTextContent(/^Chrome’s built-in AI/);
    expect(rows().first().getByRole('button', { name: 'Change model' }).all()).toHaveLength(0);
    expect(rows().nth(1).getByRole('button', { name: 'Change model' }).all()).toHaveLength(1);
  });

  it('when a test finds the model gone, says to choose another with “Change”', async () => {
    show([connection('openai', 'openai', 'gpt-retired')], undefined, {
      test: () => Promise.reject(new ProviderError('model-not-found', 'No such model.')),
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /OpenAI doesn’t have that model\. Choose another with “Change”, beside the model\.E213 · Report it$/,
      );
  });

  it('says a slower answer to a tenth of a second', () => {
    expect(answeredIn(999)).toBe('It answered in under a second.');
    expect(answeredIn(1234)).toBe('It answered in 1.2 seconds.');
  });

  it('with no AI connected, says what still works, and offers to connect one', async () => {
    const { asked } = show([]);
    await expect
      .element(page.getByText('No AI connected.', { exact: false }))
      .toHaveTextContent(
        'No AI connected. fillfree still fills everything it knows and asks you the rest.',
      );
    expect(rows().all()).toHaveLength(0);
    await userEvent.click(page.getByRole('button', { name: 'Connect an AI' }));
    expect(asked.toConnect).toBe(1);
  });

  it('offers “Connect another AI” under the ones connected', async () => {
    const { asked } = show([connection('ollama', 'ollama', 'llama-local')]);
    await expect.element(rows().first()).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Connect another AI' }));
    expect(asked.toConnect).toBe(1);
    expect(page.getByRole('button', { name: 'Connect an AI' }).all()).toHaveLength(0);
  });
});
