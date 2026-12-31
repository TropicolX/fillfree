/* Made-up school districts, on pages in the shape of AppliTrack's. */

/** What a made-up job says there. */
export interface MadeUp {
  /** What goes after its number in the page: a district's, on a site of several. */
  suffix?: string;
  title?: string;
  posted?: string;
  closes?: string;
  /** The district it's with, on a site of several. */
  district?: string;
  /** The district whose site it's on as well. */
  on?: string;
  words?: string;
}

const labelled = (label: string, said: string) =>
  `<li><span class="label" >${label}: </span><br/>&nbsp;&nbsp;<span class="normal">${said}</span><br/><br/></li>`;

function jobOn(number: string, job: MadeUp): string {
  const { suffix = '', title = 'Night Cook', district, on, closes, words } = job;
  const apply =
    on === undefined
      ? `applyFor('${number}','Food Service','Cook')`
      : `applyForOutsideDistrict('${on}','${number}','Food Service','Cook')`;
  const says = [
    `<li><span class='label'>Position Type:</span><br/>&nbsp;&nbsp;<span class='normal'>Administration/</span><span class='normal'>Principal</span><br/><br/></li>`,
    labelled('Date Posted', job.posted ?? '2/10/2027'),
    labelled('Location', 'Lighthouse School'),
    ...(closes === undefined ? [] : [labelled(' Closing Date', closes)]),
    ...(district === undefined ? [] : [labelled('District', district)]),
  ];
  const id = `${number}_${suffix}`;
  const description =
    words === undefined
      ? ''
      : `<span>&nbsp&nbsp</span><span class="label" >Additional Information: &nbsp;</span><span class="normal"><a href="javascript:void(toggle_block('DescriptionText${id}'))"><u>Show/Hide</u></a></span><br/><span id='DescriptionText${id}' style='border: 1px solid black; display:none;'><span class="normal">${words}</span></span>`;
  return (
    `<p align=center class=noprint id='p${id}h'><span class='ListHeader'>Openings as of 3/1/2027</span></p>` +
    `<ul class='postingsList' id='p${id}'><table class='title'><tr><td id='wrapword' style='padding: 5px;'>${title}</td>` +
    `<td><span class='title2'> JobID: ${number} <input type='button' value=' Apply ' onclick="${apply}" /></span></td></tr></table>` +
    `<div style='position:relative;'>${says.join('')}${description}<br/>` +
    `<div class='label' align='right'><a href='mailto:?subject=Job%20Posting'>Email To A Friend</a></div></div></ul>`
  );
}

/** A district's list, by its jobs' numbers. */
export const listOf = (jobs: Record<string, MadeUp>): string =>
  `<div id='AppliTrackListContent'>${Object.entries(jobs)
    .map(([number, job]) => jobOn(number, job))
    .join('')}</div>`;

/** Its front page: its name, its website, and the last line of its address. */
export const frontOf = (
  name: string,
  town = 'Kelpwick, UT 84401',
  website = 'http://www.kelpwick.example',
): string =>
  `<span id="LbLHeaderClientName" class="name">${name}</span><a href="${website}" id="HrefClientHomePage">Home</a>` +
  `<ul id="contactInfo" class="menu"><li><a href='${website}'>${name}</a></li><li><a href='https://maps.example/'>1 Quay Street</a><li>${town}</li></ul>`;

/** What's there while nothing else is. */
export const OFFLINE = '<title>Site Offline</title>';

/** What's there once a district has left. */
export const LEFT =
  'We’re sorry but this Frontline Recruiting and Hiring system is no longer active.';
