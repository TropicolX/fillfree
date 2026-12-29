import { expect, it } from 'vitest';
import { sha256 } from './sha256';

it('is the SHA-256 of the text, two characters a byte', async () => {
  // As `printf 'Fjørdvik' | shasum -a 256` gives it.
  expect(await sha256('Fjørdvik')).toBe(
    '3336fec07a53e56bab75418171cd76a50d305f9ef70abcbf3c2a74439f09c2b7',
  );
});
