import { handle, type Env } from './handle';

/*
 * The Worker's entry. The Workers runtime takes every export of this module as a handler and
 * won't start with any other kind, so it exports the handler alone; the rest is in handle.ts.
 */

export type { Env } from './handle';

export default {
  fetch: (request, env) => handle(request, env, new Date()),
} satisfies ExportedHandler<Env>;
