import { describe, expect, it } from 'vitest';
import { browserMicrophone, type Browser } from './microphone';

/* fillfree's microphone, against a stand-in for the browser's permissions and media devices. */

function stand(answer: 'granted' | 'prompt' | 'denied', gives: 'sound' | 'refused' | 'none') {
  const listeners = new Set<() => void>();
  const status = {
    state: answer,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  const stopped: string[] = [];
  const browser: Browser = {
    permissions: { query: () => Promise.resolve(status as unknown as PermissionStatus) },
    mediaDevices: {
      getUserMedia: () =>
        gives === 'sound'
          ? Promise.resolve({
              getTracks: () => [{ stop: () => stopped.push('track') }],
            } as unknown as MediaStream)
          : Promise.reject(
              new DOMException('', gives === 'refused' ? 'NotAllowedError' : 'NotFoundError'),
            ),
    },
  };
  const change = (to: PermissionState) => {
    status.state = to;
    for (const listener of listeners) listener();
  };
  return { browser, stopped, change };
}

describe('the microphone', () => {
  it('says where it stands, as the browser does', async () => {
    expect(await browserMicrophone(stand('prompt', 'sound').browser).state()).toBe('prompt');
    expect(await browserMicrophone(stand('denied', 'refused').browser).state()).toBe('denied');
    // A browser that won't say, as Firefox for the microphone.
    const silent: Browser = { permissions: { query: () => Promise.reject(new TypeError()) } };
    expect(await browserMicrophone(silent).state()).toBe('unknown');
    expect(await browserMicrophone({}).state()).toBe('unknown');
  });

  it('asks for the yes and lets the sound go at once', async () => {
    const { browser, stopped } = stand('prompt', 'sound');

    expect(await browserMicrophone(browser).allow()).toBe('granted');
    expect(stopped).toEqual(['track']);
  });

  it('says where it stands when the browser refuses', async () => {
    const { browser, change } = stand('prompt', 'refused');
    const microphone = browserMicrophone(browser);
    change('denied');

    expect(await microphone.allow()).toBe('denied');
  });

  it('says it’s blocked where the browser refuses and won’t say why, as Firefox', async () => {
    const refusing: Browser = {
      permissions: { query: () => Promise.reject(new TypeError()) },
      mediaDevices: {
        getUserMedia: () => Promise.reject(new DOMException('', 'NotAllowedError')),
      },
    };
    const missing: Browser = {
      permissions: { query: () => Promise.reject(new TypeError()) },
      mediaDevices: {
        getUserMedia: () => Promise.reject(new DOMException('', 'NotFoundError')),
      },
    };

    expect(await browserMicrophone(refusing).allow()).toBe('denied');
    // No microphone at all is no answer, not a refusal.
    expect(await browserMicrophone(missing).allow()).toBe('unknown');
  });

  it('hears it change, until told to stop', async () => {
    const { browser, change } = stand('prompt', 'sound');
    const heard: string[] = [];
    const stop = browserMicrophone(browser).watch((state) => heard.push(state));
    // Once the browser has answered which permission it is.
    await new Promise((done) => setTimeout(done, 0));

    change('granted');
    stop();
    change('denied');

    expect(heard).toEqual(['granted']);
  });
});
