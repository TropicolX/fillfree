import type { Profile } from '../profiles/profile';
import { NAVY, WHITE } from './colours';
import { depthOf, type Frame } from './flow';
import { paperFor } from './pages';
import { PLAIN, partsOf, type Content, type Faces, type SetResume } from './plain';

/*
 * Banner, the second resume template: Plain's parts, its header in white on a band of navy across
 * the first page's top, each section's heading and its rule in the same navy. Its measures are in
 * points.
 */

const SIDES = 54;
const ENDS = 50;
/** From the page's top edge to the header, and from the header to the band's foot. */
const ABOVE = 40;
const BELOW = 24;
/** From the band's foot to the first section's heading. */
const UNDER = 24;

/** `profile` set as Banner sets it, in `faces`, with `content` under its header if it's given. */
export function banner(profile: Profile, faces: Faces, content?: Content): SetResume {
  const { header, body } = partsOf(
    profile,
    faces,
    { ...PLAIN, header: WHITE, headings: NAVY, rule: 1 },
    content,
  );
  const paper = paperFor(profile);
  const width = paper.width - 2 * SIDES;
  // The band is as deep as the header it's behind, however many lines that wraps to.
  const depth = depthOf(header, width);
  const band = depth === 0 ? 0 : ABOVE + depth + BELOW;
  const column = (y: number): Frame => ({ x: SIDES, y, width, height: paper.height - ENDS - y });
  return {
    layout: {
      paper,
      first: {
        header: { x: SIDES, y: ABOVE, width, height: depth },
        main: column(band === 0 ? ENDS : band + UNDER),
      },
      rest: { main: column(ENDS) },
      behind: band === 0 ? [] : [{ x: 0, y: 0, width: paper.width, height: band, colour: NAVY }],
    },
    flows: { header, main: body },
  };
}
