import { describe, expect, it } from 'vitest';
import { missingReceiverAsUndefined } from './transports';

describe('missingReceiverAsUndefined', () => {
  it.each([
    'Could not establish connection. Receiving end does not exist.',
    'Error: Could not establish connection. Receiving end does not exist.',
  ])('turns "%s" into no reply', async (message) => {
    await expect(missingReceiverAsUndefined(Promise.reject(new Error(message)))).resolves.toBe(
      undefined,
    );
  });

  it('passes replies and other failures through', async () => {
    await expect(missingReceiverAsUndefined(Promise.resolve({ ok: true }))).resolves.toEqual({
      ok: true,
    });
    await expect(
      missingReceiverAsUndefined(Promise.reject(new Error('Extension context invalidated.'))),
    ).rejects.toThrow('Extension context invalidated.');
  });
});
