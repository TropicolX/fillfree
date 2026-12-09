import { afterEach, describe, expect, it } from 'vitest';
import { isSitesOwn } from './own';

/* A site's own tools, which are no question of its form. */

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * Ashby's two file inputs, under the class names a real page gives them beside its hashed ones:
 * its own reader's, and the resume's.
 */
function ashbyFiles(pane = 'ashby-application-form-autofill-pane') {
  const root = document.createElement('div');
  root.innerHTML = `
    <div class="_autofillPane_5yu8i_448 ${pane}">
      <div class="_root_xd2v0_1 ashby-application-form-autofill-input-root">
        <input type="file" id="reader"><button>Upload file</button>
      </div>
    </div>
    <div class="_fieldEntry_1e3gg_28 ashby-application-form-field-entry">
      <label for="_systemfield_resume">Resume</label>
      <div class="_container_10xk4_70 ashby-application-form-input-file">
        <input type="file" id="_systemfield_resume">
      </div>
    </div>`;
  document.body.append(root);
  const [reader, resume] = root.querySelectorAll('input');
  if (reader === undefined || resume === undefined) throw new Error('no inputs');
  return { reader, resume };
}

describe('a site’s own tools', () => {
  it('counts Ashby’s resume reader as the site’s own, and the resume’s input as a question', () => {
    const { reader, resume } = ashbyFiles();

    expect(isSitesOwn(reader, 'jobs.ashbyhq.com')).toBe(true);
    expect(isSitesOwn(resume, 'jobs.ashbyhq.com')).toBe(false);
  });

  it('knows the reader by either of its names, since each alone holds its input', () => {
    // The pane under a name fillfree hasn't seen, and the input's own box still says it.
    const { reader, resume } = ashbyFiles('_autofillPane_9zz9z_1');

    expect(isSitesOwn(reader, 'jobs.ashbyhq.com')).toBe(true);
    expect(isSitesOwn(resume, 'jobs.ashbyhq.com')).toBe(false);
  });

  it('counts nothing as a site’s own on another site, or where this test runs', () => {
    const { reader } = ashbyFiles();

    expect(isSitesOwn(reader, 'careers.example.com')).toBe(false);
    expect(isSitesOwn(reader)).toBe(false);
  });
});
