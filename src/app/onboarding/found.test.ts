import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { foundAny, foundIn } from './found';

/** A profile as a resume's read leaves it, with what's given. */
const read = (given: Record<string, unknown>) =>
  Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Ama Mensah', ...given });

const role = (id: string, title: string, company: string, current = false) => ({
  id,
  title,
  company,
  current,
});

const skill = (name: string) => ({ id: name, name });

describe('what a resume’s read found, for its card', () => {
  it('names them, the role they’re in, and two skills, counting the rest', () => {
    const found = foundIn(
      read({
        contact: { fullName: 'Ama Mensah' },
        experience: [
          role('r1', 'Deck Officer', 'Island Lines'),
          role('r2', 'Second Mate', 'Harbour Ferries', true),
        ],
        skills: ['Pilotage', 'Radar', 'First aid', 'Cargo plans'].map(skill),
      }),
    );
    expect(found).toEqual({
      name: 'Ama Mensah',
      role: 'Second Mate, Harbour Ferries',
      skills: ['Pilotage', 'Radar'],
      more: 2,
    });
  });

  it('takes the first role the resume lists where it’s in none, and its title alone without a company', () => {
    const found = foundIn(
      read({ experience: [role('r1', 'Deck Officer', ''), role('r2', 'Cadet', 'Island Lines')] }),
    );
    expect(found.role).toBe('Deck Officer');
  });

  it('leaves out what the resume didn’t give, and says when there’s nothing to show', () => {
    const nothing = foundIn(read({ contact: { fullName: '  ' } }));
    expect(nothing).toEqual({ skills: [], more: 0 });
    expect(foundAny(nothing)).toBe(false);
    expect(foundAny(foundIn(read({ skills: [skill('Radar')] })))).toBe(true);
  });
});
