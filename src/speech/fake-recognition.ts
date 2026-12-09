import type { Recognition, RecognitionClass } from './hear';

/**
 * For tests: a stand-in for the browser's speech recognition, which hears on this device at once
 * and hears whatever a test says it does (`hears`). Each listening it starts is kept, newest last.
 */
export function fakeRecognition() {
  const made: (Recognition & { started: boolean })[] = [];
  class Fake {
    lang = '';
    interimResults = false;
    continuous = true;
    processLocally?: boolean;
    onresult: Recognition['onresult'] = null;
    onerror: Recognition['onerror'] = null;
    onend: Recognition['onend'] = null;
    started = false;
    static available() {
      return Promise.resolve('available' as const);
    }
    constructor() {
      made.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }
  const Class = Fake as unknown as RecognitionClass;
  /** The newest listening hears these words, as the browser gives a final result. */
  const hears = (words: string) => {
    made.at(-1)?.onresult?.({
      results: [Object.assign([{ transcript: words }], { isFinal: true })],
    });
  };
  /** The newest listening is refused the microphone, as a browser that isn't allowed to says. */
  const refuses = () => {
    made.at(-1)?.onerror?.({ error: 'not-allowed' });
  };
  return { Class, made, hears, refuses };
}
