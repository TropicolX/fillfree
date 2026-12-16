import { describe, expect, it } from 'vitest';
import { asOne, capitalized, range } from './text';

describe('a line with a capital at its start', () => {
  it('capitalizes only the first letter, and leaves a name in its own case', () => {
    expect(capitalized('your local model server is busy right now')).toBe(
      'Your local model server is busy right now',
    );
    expect(capitalized('LM Studio has no models yet')).toBe('LM Studio has no models yet');
    expect(capitalized('')).toBe('');
  });

  it('keeps fillfree lowercase, as it always is', () => {
    expect(capitalized('fillfree couldn’t reach Ollama')).toBe('fillfree couldn’t reach Ollama');
  });
});

describe('words said as one', () => {
  it('holds a date or a time on one line, leaving a space that already doesn’t break as it is', () => {
    expect(asOne('Tue, Dec 22')).toBe('Tue,\u00a0Dec\u00a022');
    expect(asOne('2:00\u202fPM')).toBe('2:00\u202fPM');
    expect(asOne('4 Dec 2025')).toBe('4\u00a0Dec\u00a02025');
  });

  it('holds a range’s “to” to both its ends', () => {
    expect(range('14:00', '14:45')).toBe('14:00\u00a0to\u00a014:45');
    expect(range('2019', 'now')).toBe('2019\u00a0to\u00a0now');
  });
});
