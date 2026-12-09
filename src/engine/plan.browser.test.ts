import { afterEach, describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import { snapshotOf } from '../page/snapshot/fields';
import { ElementIds } from '../page/snapshot/ids';
import { Profile } from '../profiles/profile';
import { forTheModel, plan } from './plan';

/*
 * A made-up company's application form, as an ATS writes it, read by the page snapshot and
 * planned: what code fills, what the person answers, and how much is left for a model.
 */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.replaceChildren();
});

const FORM = `
  <form>
    <label>First name <input name="first_name" autocomplete="given-name"></label>
    <label>Last name <input name="last_name" autocomplete="family-name"></label>
    <label>Email <input type="email" name="email"></label>
    <label>Phone <input type="tel" name="phone"></label>
    <label>LinkedIn profile <input type="url" name="linkedin"></label>
    <label>Resume/CV <input type="file" name="resume"></label>
    <fieldset>
      <legend>Are you legally authorized to work in the United States?</legend>
      <label><input type="radio" name="authorized" value="1"> Yes</label>
      <label><input type="radio" name="authorized" value="0"> No</label>
    </fieldset>
    <fieldset>
      <legend>Will you now or in the future require sponsorship for employment visa status?</legend>
      <label><input type="radio" name="sponsorship" value="1"> Yes</label>
      <label><input type="radio" name="sponsorship" value="0"> No</label>
    </fieldset>
    <label>Why do you want to work here? <textarea name="why"></textarea></label>
    <label>How did you hear about us?
      <select name="source"><option value="">Select…</option><option>LinkedIn</option><option>A friend</option></select>
    </label>
    <label>Gender
      <select name="gender">
        <option value="">Select…</option><option>Man</option><option>Woman</option><option>Decline to self-identify</option>
      </select>
    </label>
  </form>`;

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Fleet planning',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea.h@example.com',
    phone: '+46 70 123 45 67',
  },
  links: [{ id: 'l1', kind: 'linkedin', url: 'https://www.linkedin.com/in/linnea-example' }],
});
const saved: Standing[] = [
  { topic: 'work', country: 'US', choice: 'yes' },
  { topic: 'gender', choice: 'woman' },
];

describe('planning a form read from the page', () => {
  it('fills its standard fields and saved answers with no model, and leaves it one question', () => {
    const fields = snapshotOf(page(FORM), new ElementIds());
    const steps = plan(fields, { profile, saved, workIn: ['US'] });
    const by = Object.fromEntries(steps.map((step) => [step.field.label, step.by]));
    expect(by).toEqual({
      'First name': 'code',
      'Last name': 'code',
      Email: 'code',
      Phone: 'code',
      'LinkedIn profile': 'code',
      'Resume/CV': 'upload',
      'Are you legally authorized to work in the United States?': 'code',
      'Will you now or in the future require sponsorship for employment visa status?': 'person',
      'Why do you want to work here?': 'model',
      // fillfree didn't find this job, so only they know how they heard of it.
      'How did you hear about us?': 'person',
      Gender: 'code',
    });
    expect(forTheModel(steps)).toBe(1);
    // The radio button it presses is the page's own, by its ID.
    const authorized = steps.find((step) => step.field.label.startsWith('Are you legally'));
    expect(authorized).toMatchObject({
      by: 'code',
      fit: { kind: 'option', option: { label: 'Yes' } },
    });
    expect(
      authorized?.by === 'code' && authorized.fit.kind === 'option' && authorized.fit.option.id,
    ).toMatch(/^e\d+$/);
  });
});
