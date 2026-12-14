import { fold } from './fold';
import { handle, type Env } from './handle';

/*
 * The Worker's entry. The Workers runtime takes every export of this module as a handler and
 * won't start with any other kind, so it exports the handler alone; the rest is in handle.ts.
 */

export type { Env } from './handle';

export default {
  fetch: (request, env) => handle(request, env, new Date()),
  // Once a day, just after midnight in UTC (`wrangler.jsonc`), the finished days are folded in.
  scheduled: (controller, env) => fold(env.TOTALS, new Date(controller.scheduledTime)),
} satisfies ExportedHandler<Env>;
