/* An employer's feed of made-up jobs, in the shape Personio gave one on 2026-12-26. */

/** A job in a feed, with these parts of it otherwise. */
export const position = ({
  id = '2904417',
  name = 'Fleet Planner (m/w/d)',
  offices = ['Lübeck'],
  parts = [['What you’ll do', '<p>Plan the routes.</p>']],
  pay = '',
  date = '2026-11-25T10:30:00+00:00',
}: {
  id?: string;
  name?: string;
  offices?: readonly [string, ...string[]];
  parts?: readonly (readonly [title: string, markup: string])[];
  pay?: string;
  date?: string;
} = {}) => {
  const [first, ...others] = offices;
  const more = others.map((office) => `<office> ${office} </office>`).join('');
  return `
  <position>
    <id>${id}</id>
    <subcompany>Kelpline Ports GmbH &amp; Co. KG</subcompany>
    <office>${first}</office>
    ${more === '' ? '' : `<additionalOffices>${more}</additionalOffices>`}
    <department>Fleet</department>
    <name>${name}</name>
    <jobDescriptions>${parts
      .map(
        ([title, markup]) => `
      <jobDescription>
        <name>${title}</name>
        <value>
          <![CDATA[${markup}]]>
        </value>
      </jobDescription>`,
      )
      .join('')}
    </jobDescriptions>
    <employmentType>permanent</employmentType>
    <schedule>full-time</schedule>
    ${pay}
    <createdAt>${date}</createdAt>
    <applyUrl>https://kelpline-ports.jobs.personio.de/job/${id}</applyUrl>
  </position>`;
};

/** The feed of an employer with these jobs. */
export const positions = (jobs: readonly string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<workzag-jobs>${jobs.join('')}\n</workzag-jobs>`;
