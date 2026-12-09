import type { WxtViteConfig } from 'wxt';

/** A Vite plugin, as WXT's own Vite takes it. */
type Plugin = Extract<NonNullable<WxtViteConfig['plugins']>[number], { name: string }>;

/** Zod's classic object schema, which sets up the fast path that compiles parsers with eval. */
const CLASSIC_SCHEMAS = /[\\/]zod[\\/]v4[\\/]classic[\\/]schemas\.js$/;
const EVAL_FAST_PATH = 'core.$ZodObjectJIT.init(inst, def);';
const PLAIN = 'core.$ZodObject.init(inst, def);';

/**
 * Builds Zod's classic objects on its plain object parser, so the fast path that compiles parsers
 * with `new Function` is never shipped. Extension pages forbid eval (Manifest V3's content security
 * policy), so that path never runs anyway, and Zod falls back to the plain parser; but Firefox's
 * add-on lint flags the code (DANGEROUS_EVAL), as Mozilla's reviewers would. Zod's `mini` build
 * does the same, with a different API.
 */
export function zodWithoutEval(): Plugin {
  return { name: 'fillfree:zod-without-eval', transform: withoutEvalFastPath };
}

/** The module `id` with Zod's eval fast path taken out, or null for every other module. */
export function withoutEvalFastPath(code: string, id: string): string | null {
  if (!CLASSIC_SCHEMAS.test(id)) return null;
  // Fails the build when Zod changes, rather than quietly shipping the eval code again.
  if (!code.includes(EVAL_FAST_PATH)) {
    throw new Error('Zod no longer sets up objects as fillfree:zod-without-eval expects.');
  }
  return code.replace(EVAL_FAST_PATH, PLAIN);
}
