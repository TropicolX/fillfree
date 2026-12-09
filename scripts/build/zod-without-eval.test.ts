import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutEvalFastPath } from './zod-without-eval';

const ZOD_SCHEMAS = resolve(import.meta.dirname, '../../node_modules/zod/v4/classic/schemas.js');

describe('withoutEvalFastPath', () => {
  it("builds Zod's classic objects on the plain parser, without the eval fast path", () => {
    const built = withoutEvalFastPath(readFileSync(ZOD_SCHEMAS, 'utf8'), ZOD_SCHEMAS);

    expect(built).toContain('core.$ZodObject.init(inst, def);');
    expect(built).not.toContain('$ZodObjectJIT');
  });

  it('leaves every other module alone', () => {
    expect(withoutEvalFastPath('const a = 1;', '/src/ai/chatgpt/account.ts')).toBeNull();
  });

  it('fails the build when Zod no longer looks as it expects', () => {
    expect(() => withoutEvalFastPath('export {}', ZOD_SCHEMAS)).toThrow(/Zod no longer/);
  });
});
