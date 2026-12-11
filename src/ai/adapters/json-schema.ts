import { z } from 'zod';

/*
 * A structured request's schema as a model is sent it: JSON Schema, without its dialect line, and
 * with each union written as `anyOf`. Zod writes a discriminated union (the agent's step is one)
 * as `oneOf`, which OpenAI's strict structured outputs don't take: the whole request is refused
 * before the model sees it. `anyOf` is the union every provider's subset has, and where each
 * branch is tagged by a `const` of its own, as a discriminated union's are, it accepts exactly
 * what `oneOf` did. The answer is still checked against the zod schema itself.
 */

/** Keywords whose keys are names, each naming a schema: a name is never a keyword. */
const NAMED = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
/** Keywords whose values are data, not schemas, so nothing in them is a keyword. */
const DATA = new Set(['const', 'enum', 'default', 'examples']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A schema and each schema in it, with `oneOf` written as `anyOf`. */
function withAnyOf(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withAnyOf);
  if (!isObject(schema)) return schema;
  return Object.fromEntries(
    Object.entries(schema).map(([key, value]) => {
      if (DATA.has(key)) return [key, value];
      const named = NAMED.has(key) && isObject(value);
      return [
        key === 'oneOf' ? 'anyOf' : key,
        named
          ? Object.fromEntries(Object.entries(value).map(([name, each]) => [name, withAnyOf(each)]))
          : withAnyOf(value),
      ];
    }),
  );
}

/** `schema` as JSON Schema for a model's structured answer. */
export function schemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema);
  return withAnyOf(json) as Record<string, unknown>;
}
