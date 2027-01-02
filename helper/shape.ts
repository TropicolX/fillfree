/** A JSON Schema's own parts, as far as they're looked at here. */
interface Schema {
  type?: unknown;
  required?: unknown;
  properties?: unknown;
  items?: unknown;
  enum?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const TYPES: Readonly<Record<string, readonly [says: string, is: (value: unknown) => boolean]>> = {
  object: ['a JSON object', isRecord],
  array: ['a list', Array.isArray],
  string: ['text', (value) => typeof value === 'string'],
  number: ['a number', (value) => typeof value === 'number'],
  integer: ['a whole number', Number.isInteger],
  boolean: ['true or false', (value) => typeof value === 'boolean'],
  null: ['null', (value) => value === null],
};

/**
 * What keeps a value from fitting a JSON Schema, in words Claude can put right, or nothing. It looks
 * at types, what's required and lists of allowed values: enough to ask again while Claude still has
 * the question. fillfree checks the whole shape when the answer gets there, as for every AI.
 */
export function misfit(value: unknown, schema: unknown, at = '"value"'): string | undefined {
  if (!isRecord(schema)) return undefined;
  const { type, required, properties, items, enum: allowed } = schema as Schema;
  const types = (Array.isArray(type) ? type : [type]).filter((each) => typeof each === 'string');
  const known = types.flatMap((each) => TYPES[each] ?? []);
  if (known.length > 0 && !types.some((each) => TYPES[each]?.[1](value))) {
    return `${at} must be ${types.map((each) => TYPES[each]?.[0] ?? each).join(' or ')}`;
  }
  if (Array.isArray(allowed) && !allowed.includes(value)) {
    return `${at} must be one of ${allowed.map((each) => JSON.stringify(each)).join(', ')}`;
  }
  if (isRecord(value)) {
    for (const name of Array.isArray(required) ? (required as unknown[]) : []) {
      if (typeof name === 'string' && !(name in value)) return `${at}.${name} is missing`;
    }
    for (const [name, each] of Object.entries(value)) {
      const wrong = isRecord(properties) && misfit(each, properties[name], `${at}.${name}`);
      if (typeof wrong === 'string') return wrong;
    }
  }
  if (Array.isArray(value)) {
    for (const [index, each] of (value as unknown[]).entries()) {
      const wrong = misfit(each, items, `${at}[${String(index)}]`);
      if (wrong !== undefined) return wrong;
    }
  }
  return undefined;
}
