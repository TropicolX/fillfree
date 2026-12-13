import type { D1Migration } from 'cloudflare:test';
import type * as Main from '../src/index';

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof Main;
    }
    interface Env extends Main.Env {
      /** The migrations, read by `vitest.config.ts` for `migrate.ts` to apply. */
      readonly MIGRATIONS: D1Migration[];
    }
  }
}
