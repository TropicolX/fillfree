/*
 * Startup Jobs' answers, in the shapes its API and its feed give, for tests: each job is a planner's
 * at an invented port unless a test says otherwise.
 */

/** The line each of its postings ends with. */
const signed = (name: string) =>
  `<p>Originally posted on <a href="https://startup.jobs/${name}">startup.jobs</a></p>`;

/** A job as its API gives it. */
export const inApi = (said: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 7012345,
  title: 'Dock Scheduler',
  url: 'https://startup.jobs/dock-scheduler-kelpline-ports-7012345?utm_source=mine&utm_medium=api',
  published_at: '2026-12-26T10:21:30Z',
  employment_type: 'full-time',
  workplace_type: 'on-site',
  location: { city: 'Ystad', state: 'Skåne', country: 'Sweden', country_code: 'SE' },
  roles: [{ title: 'Engineering', slug: 'engineering' }],
  salary: null,
  company: { name: 'Kelpline Ports', slug: 'kelpline-ports' },
  description_html: `<p>Plan the berths.</p>\n${signed('dock-scheduler-kelpline-ports-7012345')}`,
  ...said,
});

/** A page of its API's answer. */
export const apiPage = (jobs: readonly unknown[], next: number | null = null) => ({
  data: jobs,
  total_count: 90,
  has_more: next !== null,
  next_cursor: next,
});

/** A job as its feed gives it, whose words end with where it is and what it pays. */
export const inFeed = ({
  title = 'Dock Scheduler at Kelpline Ports',
  link = 'https://startup.jobs/dock-scheduler-kelpline-ports-7012345?utm_source=rss&amp;utm_medium=feed',
  words = 'Plan the berths...',
  end = 'Ystad, Sweden',
} = {}) => `<item>
      <title>${title}</title>
      <link>${link}</link>
      <guid isPermaLink="true">https://startup.jobs/dock-scheduler-kelpline-ports-7012345</guid>
      <pubDate>Fri, 25 Dec 2026 22:03:08 +0000</pubDate>
      <description>${words}\n\n${end}</description>
      <category>Engineering</category>
    </item>`;

/** Its feed. */
export const feedOf = (...items: readonly string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Startup Jobs – Engineering</title>
    <link>https://startup.jobs/roles/engineering</link>
    ${items.join('\n    ')}
  </channel>
</rss>`;
