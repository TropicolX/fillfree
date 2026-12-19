import { describe, expect, it } from 'vitest';
import { panel, settled } from './application-world';

/*
 * Whether they've had fillfree fill a form before (DESIGN 7, "What goes in, folded once they've
 * filled a form"), beside a made-up form.
 */

async function beside(before: boolean | 'fails') {
  const made = panel();
  made.world.filledBefore = before;
  made.app.start();
  await settled();
  return made;
}

const filledBefore = (seen: ReturnType<ReturnType<typeof panel>['app']['seen']>) =>
  seen.is === 'application' ? seen.filledBefore : undefined;

describe('whether they’ve filled a form before', () => {
  it('is read at each look, and said as a fill starts, for the next look', async () => {
    const { app, world } = await beside(false);
    expect(filledBefore(app.seen())).toBe(false);

    await app.fill();
    expect(world.filledBefore).toBe(true);
    // The form they've just filled still shows every row: it's their first.
    expect(filledBefore(app.seen())).toBe(false);

    await app.again();
    expect(filledBefore(app.seen())).toBe(true);
  });

  it('is no where it can’t be read, so every row shows', async () => {
    const { app } = await beside('fails');
    expect(filledBefore(app.seen())).toBe(false);
  });
});
