import { describe, expect, it } from 'vitest';
import { capitalized } from './text';

describe('a line with a capital at its start', () => {
  it('capitalizes only the first letter, and leaves a name in its own case', () => {
    expect(capitalized('your local model server is busy right now')).toBe(
      'Your local model server is busy right now',
    );
    expect(capitalized('LM Studio has no models yet')).toBe('LM Studio has no models yet');
    expect(capitalized('')).toBe('');
  });

  it('keeps fillfree lowercase, as it always is', () => {
    expect(capitalized("fillfree couldn't reach Ollama")).toBe("fillfree couldn't reach Ollama");
  });
});
