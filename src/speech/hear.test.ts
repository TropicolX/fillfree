import { describe, expect, it, vi } from 'vitest';
import {
  hearing,
  installSpeech,
  listen,
  recognitionClass,
  type Recognition,
  type RecognitionClass,
} from './hear';

/** A stand-in for the browser's speech recognition: the test says what it hears. */
function fakeRecognition({
  here,
  installs = true,
}: {
  here?: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  installs?: boolean;
} = {}) {
  const made: Recognition[] = [];
  const asked: unknown[] = [];
  class Fake implements Recognition {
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
  if (here !== undefined) {
    Class.available = (options) => {
      asked.push(options);
      return Promise.resolve(here);
    };
    Class.install = (options) => {
      asked.push(options);
      return Promise.resolve(installs);
    };
  }
  return { Class, made, asked };
}

/** A recognition event saying `parts`, the last one final or not. */
const heard = (parts: string[], final = false) => ({
  results: parts.map((transcript, index) =>
    Object.assign([{ transcript }], { isFinal: final && index === parts.length - 1 }),
  ),
});

describe('where the browser would hear the person', () => {
  it('is nowhere without speech recognition, and finds it by either of its names', async () => {
    expect(await hearing(undefined, 'chrome')).toEqual({ kind: 'none' });
    const { Class } = fakeRecognition();
    expect(recognitionClass({ webkitSpeechRecognition: Class })).toBe(Class);
    expect(recognitionClass({ SpeechRecognition: Class })).toBe(Class);
    expect(recognitionClass({})).toBeUndefined();
  });

  it('is on the device in Firefox, which hears nowhere else', async () => {
    expect(await hearing(fakeRecognition().Class, 'firefox')).toEqual({ kind: 'device' });
  });

  it('is on the device when its speech pack is there, after a download when it isn’t', async () => {
    const ready = fakeRecognition({ here: 'available' });
    expect(await hearing(ready.Class, 'chrome')).toEqual({ kind: 'device' });
    expect(ready.asked).toEqual([{ langs: ['en-US'], processLocally: true }]);
    expect(await hearing(fakeRecognition({ here: 'downloadable' }).Class, 'chrome')).toEqual({
      kind: 'download',
    });
    expect(await hearing(fakeRecognition({ here: 'downloading' }).Class, 'chrome')).toEqual({
      kind: 'download',
    });
  });

  it('is on its maker’s servers when it can’t hear on the device', async () => {
    expect(await hearing(fakeRecognition({ here: 'unavailable' }).Class, 'chrome')).toEqual({
      kind: 'cloud',
      by: 'Google',
    });
    // An older browser has no on-device check at all.
    expect(await hearing(fakeRecognition().Class, 'edge')).toEqual({
      kind: 'cloud',
      by: 'Microsoft',
    });
  });

  it('asks for the speech pack on the device, and is false when the browser can’t', async () => {
    const got = fakeRecognition({ here: 'downloadable' });
    expect(await installSpeech(got.Class)).toBe(true);
    expect(got.asked).toEqual([{ langs: ['en-US'], processLocally: true }]);
    expect(
      await installSpeech(fakeRecognition({ here: 'downloadable', installs: false }).Class),
    ).toBe(false);
    expect(await installSpeech(fakeRecognition().Class)).toBe(false);
  });
});

describe('listening', () => {
  it('hears one stretch of speech on the device, saying the words as they come', () => {
    const { Class, made } = fakeRecognition();
    const onWords = vi.fn();
    const onEnd = vi.fn();
    listen(Class, { local: true, onWords, onProblem: vi.fn(), onEnd });
    const [recognition] = made;
    expect(recognition).toMatchObject({
      lang: 'en-US',
      interimResults: true,
      continuous: false,
      processLocally: true,
      started: true,
    });
    recognition?.onresult?.(heard(['somewhere I can']));
    recognition?.onresult?.(heard(['somewhere I can  mentor', ' new hires'], true));
    expect(onWords.mock.calls).toEqual([['somewhere I can'], ['somewhere I can mentor new hires']]);
    recognition?.onend?.();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('leaves where it hears to the browser when it isn’t kept on the device', () => {
    const { Class, made } = fakeRecognition();
    listen(Class, { local: false, onWords: vi.fn(), onProblem: vi.fn(), onEnd: vi.fn() });
    expect(made[0]?.processLocally).toBeUndefined();
  });

  it('says what went wrong in the person’s terms, and stopping on purpose is nothing', () => {
    const { Class, made } = fakeRecognition();
    const onProblem = vi.fn();
    const listening = listen(Class, { local: true, onWords: vi.fn(), onProblem, onEnd: vi.fn() });
    const recognition = made[0];
    for (const error of ['not-allowed', 'service-not-allowed', 'no-speech', 'audio-capture']) {
      recognition?.onerror?.({ error });
    }
    recognition?.onerror?.({ error: 'network' });
    recognition?.onerror?.({ error: 'bad-grammar' });
    recognition?.onerror?.({ error: 'aborted' });
    expect(onProblem.mock.calls.flat()).toEqual([
      'not-allowed',
      // The speech service refused, not the microphone.
      'service',
      'no-speech',
      'no-microphone',
      'network',
      'other',
    ]);
    listening.stop();
    expect(recognition).toMatchObject({ stopped: true });
  });
});
