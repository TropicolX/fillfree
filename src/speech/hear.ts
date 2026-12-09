/*
 * Hearing the person (SPEC 4.14's "talk instead of type"):
 * the browser's own speech recognition, which gives fillfree words,
 * never the audio. On this device where it can be; on a company's servers only once the person
 * has been told whose.
 */

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface LanguageOptions {
  langs: string[];
  processLocally?: boolean;
}

/** The browser's speech recognition, as fillfree uses it. */
export interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  /** Hear on this device only (Chrome 139 and later). */
  processLocally?: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

/** Its constructor, with the on-device checks where the browser has them. */
export interface RecognitionClass {
  new (): Recognition;
  available?: (options: LanguageOptions) => Promise<Availability>;
  install?: (options: LanguageOptions) => Promise<boolean>;
}

/** The browser's speech recognition, by either of its names, if it has one. */
export function recognitionClass(scope: object = globalThis): RecognitionClass | undefined {
  const named = scope as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return named.SpeechRecognition ?? named.webkitSpeechRecognition;
}

/** Where the person's voice would be turned into words, if anywhere. */
export type Hearing =
  /** Nowhere: this browser can't, so it's typing only. */
  | { kind: 'none' }
  /** On this device, now. */
  | { kind: 'device' }
  /** On this device, after a one-time download of the browser's speech pack. */
  | { kind: 'download' }
  /** On a company's servers: Google's for Chrome, Microsoft's for Edge. */
  | { kind: 'cloud'; by: 'Google' | 'Microsoft' };

/**
 * Where this browser would hear the person, found without asking them anything. Firefox hears only
 * on the device. Chrome hears on the device once its speech pack is installed, and until fillfree
 * has asked to install it, says it would have to download it, even when it's there already. A
 * browser that can't hear on the device hears on its maker's servers.
 */
export async function hearing(
  Class: RecognitionClass | undefined,
  browser: 'chrome' | 'edge' | 'firefox',
  lang = 'en-US',
): Promise<Hearing> {
  if (Class === undefined) return { kind: 'none' };
  if (browser === 'firefox') return { kind: 'device' };
  const here = await (
    Class.available?.({ langs: [lang], processLocally: true }) ?? Promise.resolve('unavailable')
  ).catch((): Availability => 'unavailable');
  if (here === 'available') return { kind: 'device' };
  if (here === 'downloadable' || here === 'downloading') return { kind: 'download' };
  return { kind: 'cloud', by: browser === 'edge' ? 'Microsoft' : 'Google' };
}

/**
 * Asks the browser for its speech pack, so it hears on this device: from a press, as the browser
 * requires. True once it's there.
 */
export const installSpeech = (Class: RecognitionClass, lang = 'en-US'): Promise<boolean> =>
  (Class.install?.({ langs: [lang], processLocally: true }) ?? Promise.resolve(false)).catch(
    () => false,
  );

/** What went wrong while listening, in the person's terms. */
export type Problem =
  'not-allowed' | 'service' | 'no-speech' | 'no-microphone' | 'network' | 'other';

const PROBLEMS: Record<string, Problem> = {
  'not-allowed': 'not-allowed',
  // The browser's speech service refused, not the microphone: allowing the microphone wouldn't
  // help.
  'service-not-allowed': 'service',
  'no-speech': 'no-speech',
  'audio-capture': 'no-microphone',
  network: 'network',
};

/**
 * Listens once, for one stretch of speech: the words so far as they come, then the end. `local`
 * keeps it on this device. Stopping keeps what was heard; an error stops it too, and stopping on
 * purpose is none.
 */
export function listen(
  Class: RecognitionClass,
  {
    local,
    lang = 'en-US',
    onWords,
    onProblem,
    onEnd,
  }: {
    local: boolean;
    lang?: string;
    onWords: (words: string) => void;
    onProblem: (problem: Problem) => void;
    onEnd: () => void;
  },
): { stop: () => void } {
  const recognition = new Class();
  recognition.lang = lang;
  recognition.interimResults = true;
  recognition.continuous = false;
  if (local) recognition.processLocally = true;
  recognition.onresult = (event) => {
    const words = Array.from(event.results, (result) => result[0]?.transcript ?? '').join('');
    onWords(words.trim().replace(/\s+/g, ' '));
  };
  recognition.onerror = (event) => {
    if (event.error === 'aborted') return;
    onProblem(PROBLEMS[event.error] ?? 'other');
  };
  recognition.onend = onEnd;
  recognition.start();
  return {
    stop: () => {
      recognition.stop();
    },
  };
}
