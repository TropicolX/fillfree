declare global {
  interface ImportMetaEnv {
    /** `true` in a release build that offers Claude's desktop app as an AI. */
    WXT_HELPER?: string;
  }
}

/** What a build that offers it ships of the helper program: its files, by name. */
export const PROGRAM_FILE = 'helper.json';

/**
 * Whether this build offers Claude's desktop app as an AI, through the helper program (`helper/`):
 * every build does but a release, which does only where it was asked to as it was built.
 */
export const isOffered = (
  mode: string = import.meta.env.MODE,
  given: string | undefined = import.meta.env.WXT_HELPER,
): boolean => mode !== 'release' || given === 'true';
