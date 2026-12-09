/** Thrown when code reaches a state its own logic says is impossible. Always a bug, never user error. */
export class InvariantError extends Error {
  override name = 'InvariantError';
}

/** Narrows `condition` to truthy, or throws an {@link InvariantError} with `message`. */
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvariantError(message);
}

/** Compile-time exhaustiveness check for discriminated unions. */
export function assertNever(value: never, context: string): never {
  throw new InvariantError(`Unhandled ${context}: ${JSON.stringify(value)}`);
}
