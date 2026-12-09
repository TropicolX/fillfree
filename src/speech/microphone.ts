/*
 * fillfree's microphone (SPEC 4.14's talking): whether the browser lets it listen, and asking for
 * that from a press. Chrome's side panel can't show the browser's prompt,
 * so the yes is asked in a fillfree tab, and the panel, the same
 * extension, can then use it.
 */

/** Allowed, not asked yet, blocked, or not known where the browser won't say. */
export type MicrophoneState = 'granted' | 'prompt' | 'denied' | 'unknown';

export interface Microphone {
  /** Where it stands now. */
  state: () => Promise<MicrophoneState>;
  /**
   * Asks the browser, from a press, as browsers ask only then. The sound it opens is let go at
   * once: fillfree needs the yes, never the sound. Says where it then stands.
   */
  allow: () => Promise<MicrophoneState>;
  /** Hears each change to it, as when it's allowed or blocked in the browser's settings. */
  watch: (onChange: (state: MicrophoneState) => void) => () => void;
}

/** The parts of the browser's `navigator` the microphone takes. */
export interface Browser {
  permissions?: Pick<Permissions, 'query'>;
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
}

const known = (state: string): MicrophoneState =>
  state === 'granted' || state === 'prompt' || state === 'denied' ? state : 'unknown';

/** The browser's own permission for the microphone, where it says. */
const permission = async (browser: Browser): Promise<PermissionStatus | undefined> =>
  browser.permissions?.query({ name: 'microphone' }).catch((): undefined => undefined);

/** The microphone as this browser has it. */
export function browserMicrophone(browser: Browser = navigator): Microphone {
  const state = async () => {
    const status = await permission(browser);
    return status === undefined ? 'unknown' : known(status.state);
  };
  return {
    state,
    allow: async () => {
      const got = await browser.mediaDevices?.getUserMedia({ audio: true }).then(
        (stream) => ({ stream, refused: false }),
        (error: unknown) => ({
          stream: undefined,
          refused: error instanceof DOMException && error.name === 'NotAllowedError',
        }),
      );
      for (const track of got?.stream?.getTracks() ?? []) track.stop();
      if (got?.stream !== undefined) return 'granted';
      const refused = got?.refused === true;
      // Refused, or no microphone: the permission says which, where the browser says. Where it
      // won't, as Firefox, the refusal itself does; a prompt closed unanswered
      // in Chrome stays "prompt".
      const now = await state();
      return now === 'unknown' && refused ? 'denied' : now;
    },
    watch: (onChange) => {
      let status: PermissionStatus | undefined;
      let stopped = false;
      const changed = () => {
        if (status !== undefined) onChange(known(status.state));
      };
      void permission(browser).then((found) => {
        if (stopped || found === undefined) return;
        status = found;
        status.addEventListener('change', changed);
      });
      return () => {
        stopped = true;
        status?.removeEventListener('change', changed);
      };
    },
  };
}
