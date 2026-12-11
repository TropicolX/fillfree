import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Turn } from '../../agent/action';
import { schemaFor } from './json-schema';

describe('schemaFor', () => {
  it('writes the agent’s step, a discriminated union, as anyOf, its branches as they were', () => {
    const sent = schemaFor(Turn);
    const text = JSON.stringify(sent);

    expect(text).not.toContain('"oneOf"');
    expect(text).not.toContain('$schema');
    const zod = z.toJSONSchema(Turn) as unknown as { properties: { step: { oneOf: unknown[] } } };
    expect(sent).toMatchObject({
      type: 'object',
      required: ['step'],
      additionalProperties: false,
      properties: { step: { anyOf: zod.properties.step.oneOf } },
    });
  });

  it('keeps a property named oneOf, and data that says it, as they are', () => {
    const Odd = z.object({
      oneOf: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('oneOf') }),
        z.object({ kind: z.literal('other') }),
      ]),
    });

    expect(schemaFor(Odd)).toMatchObject({
      properties: {
        oneOf: {
          anyOf: [
            { properties: { kind: { const: 'oneOf' } } },
            { properties: { kind: { const: 'other' } } },
          ],
        },
      },
    });
  });
});
