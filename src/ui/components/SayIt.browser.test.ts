import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Hearing, Recognition, RecognitionClass } from '../../speech/hear';
import { SayIt } from './SayIt';

/*
 * "Say it" beside a box, as a person uses it, with a stand-in for the browser's speech recognition
 * that the test makes hear things.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function fakeRecognition(installs = true) {
  const made: (Recognition & { stopped: boolean; started: boolean })[] = [];
  let finishInstall: (got: boolean) => void = () => undefined;
  class Fake {
    lang = '';
    interimResults = false;
    continuous = true;
    processLocally?: boolean;
    onresult: Recognition['onresult'] = null;
    onerror: Recognition['onerror'] = null;
    onend: Recognition['onend'] = null;
    started = false;
    stopped = false;
    constructor() {
      made.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
    }
    abort() {
      this.stopped = true;
    }
  }
  const Class = Fake as unknown as RecognitionClass;
  Class.install = () =>
    new Promise<boolean>((done) => {
      finishInstall = done;
    });
  return {
    Class,
    made,
    install: () => {
      finishInstall(installs);
    },
  };
}

/** A box with "Say it" beside it, as a card has, keeping the person's yes as the page does. */
function Box({
  speech,
  onAgreed,
}: {
  speech: { Class: RecognitionClass; hearing: Hearing };
  onAgreed: (() => void) | undefined;
}) {
  const [value, setValue] = useState('');
  const [agreed, setAgreed] = useState(false);
  return createElement(
    'div',
    null,
    createElement('label', { htmlFor: 'line' }, 'In your own words'),
    createElement('input', {
      id: 'line',
      value,
      onChange: (event: { target: { value: string } }) => {
        setValue(event.target.value);
      },
    }),
    createElement(SayIt, {
      speech: {
        ...speech,
        agreed,
        onAgreed: () => {
          setAgreed(true);
          onAgreed?.();
        },
      },
      value,
      onChange: setValue,
      onType: () => {
        document.getElementById('line')?.focus();
      },
    }),
  );
}

function show(hearing: Hearing, Class: RecognitionClass, onAgreed?: () => void) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(createElement(Box, { speech: { Class, hearing }, onAgreed }));
}

const sayIt = () => page.getByRole('button', { name: 'Say it' });
const box = () => page.getByLabelText('In your own words');
const hears = (recognition: Recognition | undefined, words: string) => {
  recognition?.onresult?.({ results: [Object.assign([{ transcript: words }], { isFinal: true })] });
};

describe('Say it', () => {
  it('listens on the device at once, and adds what it hears after what was typed', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'device' }, Class);
    await userEvent.fill(box(), 'I want');
    await userEvent.click(sayIt());
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Listening on this device… fillfree keeps your words, never the sound.');
    const recognition = made[0];
    expect(recognition).toMatchObject({ started: true, processLocally: true });
    hears(recognition, 'a quiet team');
    await expect.element(box()).toHaveValue('I want a quiet team');
    recognition?.onend?.();
    await expect.element(sayIt()).toBeInTheDocument();
    await expect.element(page.getByRole('status')).toHaveTextContent('');
  });

  it('says while it listens that fillfree keeps the words, never the sound, and only words reach the box', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'cloud', by: 'Google' }, Class);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Talk' }));

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Listening on Google’s servers… fillfree keeps your words, never the sound.',
      );
    hears(made[0], 'the night crossings');
    await expect.element(box()).toHaveValue('the night crossings');
  });

  it('starts nothing once disabled, after a download or from a choice still open', async () => {
    const { Class, made, install } = fakeRecognition();
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const render = (hearing: Hearing, isDisabled: boolean) => {
      flushSync(() => {
        shown.render(
          createElement(SayIt, {
            speech: { Class, hearing, agreed: false, onAgreed: () => undefined },
            value: '',
            onChange: () => undefined,
            onType: () => undefined,
            isDisabled,
          }),
        );
      });
    };

    // The download said yes to, then the words go in before it's there.
    render({ kind: 'download' }, false);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Download, then talk' }));
    render({ kind: 'download' }, true);
    install();
    await new Promise((done) => setTimeout(done, 0));
    expect(made).toEqual([]);
    await expect.element(sayIt()).toBeDisabled();

    // Where they'd be heard still asked, then the words go in: the choice is gone.
    render({ kind: 'cloud', by: 'Google' }, false);
    await userEvent.click(sayIt());
    await expect.element(page.getByRole('button', { name: 'Talk' })).toBeVisible();
    render({ kind: 'cloud', by: 'Google' }, true);
    await expect.element(page.getByRole('button', { name: 'Talk' })).not.toBeInTheDocument();
    expect(made).toEqual([]);
  });

  it('offers to allow the microphone elsewhere where it’s refused here and that’s possible', async () => {
    const { Class, made } = fakeRecognition();
    const allowed: true[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const render = (allow?: () => void) => {
      flushSync(() => {
        shown.render(
          createElement(SayIt, {
            speech: {
              Class,
              hearing: { kind: 'device' },
              agreed: false,
              onAgreed: () => undefined,
              ...(allow === undefined ? {} : { allow }),
            },
            value: '',
            onChange: () => undefined,
            onType: () => undefined,
          }),
        );
      });
    };

    render(() => allowed.push(true));
    await userEvent.click(sayIt());
    made.at(-1)?.onerror?.({ error: 'not-allowed' });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree can’t use the microphone here yet. Allow it once in Settings, or type it.',
      );
    // A microphone not yet allowed is theirs to allow: no code.
    expect(page.getByRole('link', { name: 'Report it' }).all()).toEqual([]);
    await userEvent.click(page.getByRole('button', { name: 'Allow the microphone' }));
    expect(allowed).toEqual([true]);

    // A refused speech service isn't the microphone: Settings can't help, so no link.
    await userEvent.click(sayIt());
    made.at(-1)?.onerror?.({ error: 'service-not-allowed' });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'Your browser won’t let fillfree use its speech service here. Type it instead.',
      );
    await expectReportIt('E505', 'form');
    expect(document.body.textContent).not.toContain('Allow the microphone');

    // With nowhere to send them, it says to allow it in the browser, as before.
    render();
    await userEvent.click(sayIt());
    made.at(-1)?.onerror?.({ error: 'not-allowed' });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree can’t use the microphone. Allow it for fillfree in your browser’s settings, or type it.',
      );
    expect(document.body.textContent).not.toContain('Allow the microphone');
    expect(page.getByRole('link', { name: 'Report it' }).all()).toEqual([]);
  });

  it('gives what went wrong in the browser its code, and nothing heard none', async () => {
    const { Class, made } = fakeRecognition();
    for (const [error, says, code] of [
      ['network', 'Couldn’t reach the speech service. Try again, or type it.', 'E506'],
      ['language-not-supported', 'That didn’t work. Type it instead.', 'E507'],
      ['no-speech', 'Didn’t catch anything. Try again, or type it.', undefined],
    ] as const) {
      show({ kind: 'device' }, Class);
      await userEvent.click(sayIt());
      made.at(-1)?.onerror?.({ error });
      await expect.element(page.getByRole('alert')).toHaveTextContent(says);
      if (code === undefined)
        expect(page.getByRole('link', { name: 'Report it' }).all()).toEqual([]);
      else await expectReportIt(code, 'form');
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('asks before the download, and listens on the device once it’s there', async () => {
    const { Class, made, install } = fakeRecognition();
    show({ kind: 'download' }, Class);
    await userEvent.click(sayIt());
    const ask = page.getByRole('group', { name: 'Where you’d be heard' });
    await expect
      .element(
        ask.getByText(
          'Chrome can hear you on this device, after a one-time download of about 60 MB.',
        ),
      )
      .toBeInTheDocument();
    const download = ask.getByRole('button', { name: 'Download, then talk' });
    await expect.element(download).toHaveFocus();
    expect(made).toHaveLength(0);
    await userEvent.click(download);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Getting Chrome’s speech pack…');
    install();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Listening on this device… fillfree keeps your words, never the sound.');
    expect(made[0]).toMatchObject({ processLocally: true });
  });

  it('says so when the download doesn’t happen', async () => {
    const { Class, install } = fakeRecognition(false);
    show({ kind: 'download' }, Class);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Download, then talk' }));
    install();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Chrome couldn’t get its speech pack. Type it instead.');
    await expectReportIt('E508', 'form');
  });

  it('names whose servers would hear, and asks once a visit', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'cloud', by: 'Microsoft' }, Class);
    await userEvent.click(sayIt());
    await expect
      .element(
        page
          .getByRole('group', { name: 'Where you’d be heard' })
          .getByText('Edge turns what you say into words on Microsoft’s servers.'),
      )
      .toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: 'Talk' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Listening on Microsoft’s servers… fillfree keeps your words, never the sound.',
      );
    expect(made[0]?.processLocally).toBeUndefined();
    await userEvent.click(page.getByRole('button', { name: 'Stop' }));
    expect(made[0]?.stopped).toBe(true);
    made[0]?.onend?.();
    await userEvent.click(sayIt());
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Listening on Microsoft’s servers… fillfree keeps your words, never the sound.',
      );
    expect(made).toHaveLength(2);
  });

  it('hands focus to the box when they’d rather type', async () => {
    show({ kind: 'cloud', by: 'Google' }, fakeRecognition().Class);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Type instead' }));
    await expect.element(box()).toHaveFocus();
    await expect
      .element(page.getByRole('group', { name: 'Where you’d be heard' }))
      .not.toBeInTheDocument();
  });

  it('says what went wrong and what to do, and isn’t there where the browser can’t hear', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'device' }, Class);
    await userEvent.click(sayIt());
    made[0]?.onerror?.({ error: 'not-allowed' });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree can’t use the microphone. Allow it for fillfree in your browser’s settings, or type it.',
      );
    root?.unmount();
    document.body.replaceChildren();
    show({ kind: 'none' }, Class);
    await expect.element(box()).toBeInTheDocument();
    expect(document.querySelector('button')).toBeNull();
  });

  it('stops listening when the person types, and keeps what they typed', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'device' }, Class);
    await userEvent.fill(box(), 'I want');
    await userEvent.click(sayIt());
    const recognition = made[0];
    hears(recognition, 'a quiet');
    await expect.element(box()).toHaveValue('I want a quiet');
    // They type over it: typing takes over, and listening stops.
    await userEvent.fill(box(), 'I want a quiet team now');
    await expect.element(sayIt()).toBeInTheDocument();
    expect(recognition?.stopped).toBe(true);
    // What the recognition was still hearing doesn't write over them.
    hears(recognition, 'a quiet team');
    await expect.element(box()).toHaveValue('I want a quiet team now');
  });

  it('leaves a stopped listening’s late words and end out of the next one', async () => {
    const { Class, made } = fakeRecognition();
    show({ kind: 'device' }, Class);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Stop' }));
    // Listening again before the first one has finished stopping.
    await userEvent.click(sayIt());
    const [first, second] = made;
    hears(first, 'stale words');
    first?.onend?.();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Listening on this device… fillfree keeps your words, never the sound.');
    await expect.element(box()).toHaveValue('');
    // The second one still hears, and still stops.
    hears(second, 'fresh words');
    await expect.element(box()).toHaveValue('fresh words');
    await userEvent.click(page.getByRole('button', { name: 'Stop' }));
    expect(second?.stopped).toBe(true);
  });

  it('starts nothing when the card is gone before the download finishes, and the yes still holds', async () => {
    const { Class, made, install } = fakeRecognition();
    let agreed = 0;
    show({ kind: 'download' }, Class, () => {
      agreed += 1;
    });
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Download, then talk' }));
    expect(agreed).toBe(0);
    root?.unmount();
    root = undefined;
    install();
    await new Promise((done) => setTimeout(done, 50));
    expect(made).toHaveLength(0);
    // The pack is on the device now, so the page's next card listens without asking.
    expect(agreed).toBe(1);
  });

  it('keeps what was typed while the download came, and adds after it', async () => {
    const { Class, made, install } = fakeRecognition();
    show({ kind: 'download' }, Class);
    await userEvent.click(sayIt());
    await userEvent.click(page.getByRole('button', { name: 'Download, then talk' }));
    await userEvent.fill(box(), 'a small team');
    install();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Listening on this device… fillfree keeps your words, never the sound.');
    hears(made[0], 'near the sea');
    await expect.element(box()).toHaveValue('a small team near the sea');
  });
});
