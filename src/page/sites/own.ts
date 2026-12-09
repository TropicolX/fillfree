/**
 * Controls that are a site's own tools and no question of its form, a site at a time. They're
 * left out of the reading, so they're never planned, filled, attached to, or listed for the
 * person. Each is named by a class the site keeps stable, measured on the real page.
 */
const OWN: readonly { hosts: readonly string[]; controls: string }[] = [
  // Ashby's "Autofill from resume": its own reader, which writes what it reads over the form.
  // On a real page its input sits in `ashby-application-form-autofill-input-root`, inside
  // `ashby-application-form-autofill-pane`. It's matched by what those names share, so the
  // pane's other parts are covered too, and never by its hashed class names, which change.
  {
    hosts: ['jobs.ashbyhq.com'],
    controls: '[class*="ashby-application-form-autofill"] input[type="file"]',
  },
];

/** Whether a control is one of its site's own tools, and no question. */
export const isSitesOwn = (
  element: Element,
  host = element.ownerDocument.location.hostname,
): boolean => OWN.some((each) => each.hosts.includes(host) && element.matches(each.controls));
