import { describe, expect, it } from 'vitest';
import { packageOf } from './bundled-packages';

const bundlerDir = (name: string) => `/repo/node_modules/.pnpm/${name}@1.0.0/node_modules/${name}`;

describe('packageOf', () => {
  it('names the package a module comes from, scoped or not, and the folder it was read from', () => {
    expect(
      packageOf(
        '/repo/node_modules/.pnpm/@react-aria+utils@3.0.0/node_modules/@react-aria/utils/dist/main.js',
        bundlerDir,
      ),
    ).toEqual({
      name: '@react-aria/utils',
      dir: '/repo/node_modules/.pnpm/@react-aria+utils@3.0.0/node_modules/@react-aria/utils',
    });
    expect(packageOf('/repo/node_modules/react/index.js?commonjs-exports', bundlerDir)).toEqual({
      name: 'react',
      dir: '/repo/node_modules/react',
    });
    expect(packageOf('C:\\repo\\node_modules\\zod\\v4\\index.js', bundlerDir)?.name).toBe('zod');
  });

  it("names the bundler for the helpers it writes into the build, and nothing for fillfree's own files", () => {
    expect(packageOf('\0vite/preload-helper.js', bundlerDir)).toEqual({
      name: 'vite',
      dir: bundlerDir('vite'),
    });
    expect(packageOf('\0rolldown/runtime.js', bundlerDir)?.name).toBe('rolldown');
    expect(packageOf('/repo/src/ui/components/Button.tsx', bundlerDir)).toBeUndefined();
    expect(packageOf('\0virtual:some-entrypoint', bundlerDir)).toBeUndefined();
  });
});
