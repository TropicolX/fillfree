/* An employer's feed of made-up jobs, in the shape Teamtailor gave one on 2026-12-26. */

/** A job in a feed, with these parts of it otherwise. */
export const item = ({
  link = 'https://northwind-freight.teamtailor.com/jobs/4417702-fleet-planner',
  title = 'Fleet Planner',
  date = 'Wed, 25 Nov 2026 11:30:00 +0100',
  remote = 'hybrid',
  places = [['Ystad', 'Sweden']],
  description = '&lt;p&gt;Plan the routes.&lt;/p&gt;',
}: {
  link?: string;
  title?: string;
  date?: string;
  remote?: string;
  places?: readonly (readonly [city: string, country: string])[];
  description?: string;
} = {}) => `
    <item>
      <title>${title}</title>
      <description>${description}</description>
      <pubDate>${date}</pubDate>
      <link>${link}</link>
      <remoteStatus>${remote}</remoteStatus>
      <guid>7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f</guid>
      <tt:locations>${places
        .map(
          ([city, country]) => `
        <tt:location>
          <tt:name/>
          <tt:address>Hamngatan 1</tt:address>
          <tt:zip>271 39</tt:zip>
          <tt:city>${city}</tt:city>
          <tt:country>${country}</tt:country>
        </tt:location>`,
        )
        .join('')}
      </tt:locations>
      <tt:department>Harbour &amp; Fleet</tt:department>
      <tt:role/>
    </item>`;

/** The feed on an employer's site, with these jobs. */
export const feed = (jobs: readonly string[], site = 'northwind-freight.teamtailor.com') =>
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations">
  <channel>
    <title>Northwind Freight</title>
    <description/>
    <link>https://${site}/jobs</link>${jobs.join('')}
  </channel>
</rss>`;

/** A feed as the network gives it. */
export const feedAnswer = (xml: string) =>
  new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
