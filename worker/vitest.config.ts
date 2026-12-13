import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The tests run in the Workers runtime, with a local D1 database that each test file migrates.
export default defineConfig(async () => {
  const migrations = await readD1Migrations('migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: { bindings: { MIGRATIONS: migrations } },
      }),
    ],
    test: { setupFiles: ['./test/migrate.ts'] },
  };
});
