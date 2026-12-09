// The plugin ships no types; this is the part the lint tests use.
declare module 'eslint-plugin-no-unsanitized' {
  import type { Linter } from 'eslint';

  const plugin: { configs: { recommended: Linter.Config } };
  export default plugin;
}
