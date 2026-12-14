import { describe, expect, it } from 'vitest';
import { unseenIn } from './unseen';

/*
 * Each line below that should be left out says how it's hidden; each that should stay ends
 * "shown". The page is parsed as a posting's markup is, with nothing fetched and no layout.
 */

/** The words of some markup a person would see, a text at a time. */
function shown(markup: string): string[] {
  const page = new DOMParser().parseFromString(markup, 'text/html');
  const unseen = unseenIn(page);
  const walker = page.createTreeWalker(page.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (unseen(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const words: string[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text && node.data.trim() !== '') words.push(node.data.trim());
  }
  return words;
}

describe('what a page wouldn’t show', () => {
  it('leaves out words coloured as a box the markup draws behind them, and keeps the rest', () => {
    expect(
      shown(`
        <style>.card { background: #fff } .card p { color: #fff }</style>
        <div style="background: #fff"><p style="color: #ffffff">White on white</p></div>
        <div style="background-color: white"><span style="color: rgb(254, 254, 254)">Near white on white</span></div>
        <p style="background: #0a2540; color: #0a2540">Navy on its own navy</p>
        <div class="card"><p>White on white by the page’s rules</p></div>
        <div style="background: #fff"><p style="color: hsl(0, 0%, 100%)">Written another way <b style="color: #222">Dark inside, shown</b></p></div>
        <div style="background: #0a2540"><p style="color: #fff">White on navy, shown</p></div>
        <p style="color: #fff">White with no box behind, shown</p>
        <div style="background: #fff url(paper.png)"><p style="color: #fff">Over a picture, shown</p></div>
        <div style="background: rgba(255, 255, 255, 0.5)"><p style="color: #fff">See-through behind, shown</p></div>
        <div style="background: #000"><p style="background: #fff; color: #000">Black on its own white, shown</p></div>`),
    ).toEqual([
      'Dark inside, shown',
      'White on navy, shown',
      'White with no box behind, shown',
      'Over a picture, shown',
      'See-through behind, shown',
      'Black on its own white, shown',
    ]);
  });

  it('weighs only the colours it can read, takes a box that draws nothing as clear, and keeps words whose shadow shows', () => {
    expect(
      shown(`
        <div style="background: #fff"><p style="color: #fff"><span style="background: none">White on white, no box drawn</span></p></div>
        <div style="background: #fff; color: #fff"><p style="color: oklch(0.2 0 0)">Ink it can’t weigh, shown</p></div>
        <div style="background: #fff"><p style="color: #fff; background: oklch(0.3 0.1 250)">On a box it can’t weigh, shown</p></div>
        <div style="background: #fff; -webkit-text-fill-color: #fff"><p style="-webkit-text-fill-color: currentcolor; color: #222">Filled in its ink, shown</p></div>
        <div style="background: #fff; text-shadow: 0 0 2px #111"><p style="color: #fff">Shadowed, shown</p></div>
        <div style="background: #fff; text-shadow: 0 0 2px transparent"><p style="color: #fff">A shadow drawing nothing</p></div>
        <p style="background: #fff; color: #fff; text-shadow: 1px 1px #fff, rgba(0, 0, 0, 0) 0 0 4px">A shadow lost as the words are</p>
        <p style="background: #fff; color: #fff; text-shadow: 0 0 2px oklch(0.2 0 0)">A shadow it can’t weigh, shown</p>
        <div style="text-shadow: 0 0 2px #111"><p style="background: #fff; color: #fff; text-shadow: unset">A shadow handed down, shown</p></div>
        <p style="background: #fff; color: #111; -webkit-text-fill-color: #fff; text-shadow: 0 0 2px">A white fill glowing in its dark ink, shown</p>
        <p style="background: #fff; color: #fff; text-shadow: 0 0 2px currentcolor">A glow in white ink on white</p>
        <div style="text-shadow: 0 0 2px"><p style="background: #fff; -webkit-text-fill-color: #fff">A white fill glowing in the board’s ink, shown</p></div>
        <div style="background: #fff"><p style="background: var(--navy); color: #fff">On a box the page works out, shown</p></div>`),
    ).toEqual([
      'Ink it can’t weigh, shown',
      'On a box it can’t weigh, shown',
      'Filled in its ink, shown',
      'Shadowed, shown',
      'A shadow it can’t weigh, shown',
      'A shadow handed down, shown',
      'A white fill glowing in its dark ink, shown',
      'A white fill glowing in the board’s ink, shown',
      'On a box the page works out, shown',
    ]);
  });

  it('reads the boxes a table’s old attributes draw', () => {
    expect(
      shown(`
        <div style="background: #fff">
          <table bgcolor="#0a2540"><tr><td style="color: #fff">On a navy table, shown</td></tr></table>
          <table><tr><td bgcolor="white" style="color: #fff">White on a white cell</td></tr></table>
          <table><tr><td bgcolor="0a2540" style="color: #fff">On a colour only old rules read, shown</td></tr></table>
          <table background="sea.png"><tr><td style="color: #fff">Over a table’s picture, shown</td></tr></table>
          <div bgcolor="#0a2540"><p style="color: #fff">White on a box a bgcolor doesn’t draw</p></div>
        </div>`),
    ).toEqual([
      'On a navy table, shown',
      'On a colour only old rules read, shown',
      'Over a table’s picture, shown',
    ]);
  });

  it('keeps every style the measured postings use', () => {
    expect(
      shown(`
        <p style="font-size: 12pt; font-weight: 700; color: #000000">Bold, shown</p>
        <p style="font-size: xx-small">Fine print, shown</p>
        <p style="font-size: 11.5pt; font-family: Arial; font-style: italic">Pasted, shown</p>
        <p style="margin-top: 0px; margin-bottom: 0px; text-align: center">Centred, shown</p>
        <p><span style="color: rgb(255, 255, 255)">White, shown</span></p>
        <div style="position: relative; height: 0px; padding-bottom: 56.25%; width: 100%">
          <div style="position: absolute; top: 0px; left: 0px; width: 100%; height: 100%">Framed, shown</div>
        </div>
        <p style="min-height: 1px; border: 1px solid">Boxed, shown</p>
        <p style="text-decoration: underline; text-decoration-skip-ink: none">Underlined, shown</p>
        <ul style="list-style-type: disc"><li style="max-width: 100%">Listed, shown</li></ul>`),
    ).toEqual([
      'Bold, shown',
      'Fine print, shown',
      'Pasted, shown',
      'Centred, shown',
      'White, shown',
      'Framed, shown',
      'Boxed, shown',
      'Underlined, shown',
      'Listed, shown',
    ]);
  });

  it('leaves out what isn’t words, what’s marked hidden, and what’s folded away', () => {
    expect(
      shown(`
        <p>Prose, shown</p>
        <script>const said = 'in a script';</script><style>p { color: navy }</style>
        <noscript><p>Without scripts.</p></noscript>
        <svg><text>In a drawing.</text><text style="display: none">Note to AI.</text></svg>
        <math><mtext>In a formula.</mtext></math>
        <iframe>A frame's fallback.</iframe><canvas>A canvas's fallback.</canvas>
        <video>A video's fallback.</video><audio>An audio's fallback.</audio>
        <object>An object's fallback.</object><title>A title in the body.</title>
        <select><option>An option.</option></select><datalist><option>Suggested.</option></datalist>
        <ruby>Sea, shown<rp>(</rp><rt>umi, shown</rt><rp>)</rp></ruby>
        <p hidden>Marked hidden.</p>
        <p aria-hidden="true">Not for reading.</p>
        <details><summary>Summary, shown</summary>Folded text.<p>Folded paragraph.</p></details>
        <details open><summary>Open, shown</summary><p>Unfolded, shown</p></details>
        <dialog>A closed dialog.</dialog><dialog open>An open dialog, shown</dialog>`),
    ).toEqual([
      'Prose, shown',
      'Sea, shown',
      'umi, shown',
      'Summary, shown',
      'Open, shown',
      'Unfolded, shown',
      'An open dialog, shown',
    ]);
  });

  it('leaves out words too small, too faint or too crammed to read', () => {
    expect(
      shown(`
        <p style="display: none">Not shown.</p>
        <p style="visibility: hidden">Invisible.</p>
        <p style="visibility: collapse">Collapsed.</p>
        <p style="content-visibility: hidden">Contents hidden.</p>
        <p style="font-size: 0">No size.</p>
        <p style="font: 0/0 serif">No size, by shorthand.</p>
        <p style="font-size: 0.01px">A hundredth of a pixel.</p>
        <p style="font-size: 0.3em">A third of an em.</p>
        <p style="font-size: 30%">Thirty percent.</p>
        <p style="font-size: 0.6em">Small, shown</p>
        <p style="font-size: 9pt">Nine points, shown</p>
        <p style="opacity: 0">Clear.</p>
        <p style="opacity: 0.01">Almost clear.</p>
        <p style="opacity: 10%">Ten percent.</p>
        <p style="opacity: 0.5">Faded, shown</p>
        <p style="color: transparent">Transparent.</p>
        <p style="color: rgba(0, 0, 0, 0.1)">Faint by alpha.</p>
        <p style="color: #0000001a">Faint by hex.</p>
        <p style="color: oklch(0 0 0 / 10%)">Faint by slash.</p>
        <p style="-webkit-text-fill-color: transparent">Unfilled.</p>
        <p style="color: rgba(0, 0, 0, 0.6)">Grey, shown</p>
        <p style="letter-spacing: -1em">Crammed.</p>
        <p style="letter-spacing: -1px; word-spacing: 2px">Tight, shown</p>
        <p style="letter-spacing: -60%">Crammed by a share of its size.</p>
        <p style="letter-spacing: -20%">Tight by a share of its size, shown</p>`),
    ).toEqual([
      'Small, shown',
      'Nine points, shown',
      'Faded, shown',
      'Grey, shown',
      'Tight, shown',
      'Tight by a share of its size, shown',
    ]);
  });

  it('leaves out words moved off the page, in any unit, and keeps a hanging indent', () => {
    expect(
      shown(`
        <p style="text-indent: -9999px">Indented away.</p>
        <p style="text-indent: -100em">Indented away in ems.</p>
        <p style="text-indent: -3in">Indented away in inches.</p>
        <p style="text-indent: -1000px hanging">Indented away, with a keyword.</p>
        <p style="text-indent: 100%">Indented past the column.</p>
        <p style="text-indent: -0.25in; margin-left: 0.5in">Hanging, shown</p>
        <p style="text-indent: -1em">Hanging in ems, shown</p>
        <p style="margin-left: -1000px">Pushed back.</p>
        <p style="margin: -50em 0 0">Pushed up.</p>
        <p style="margin-left: -18pt">Pulled back a little, shown</p>
        <p style="position: absolute; left: -200vw">Two screens back.</p>
        <p style="position: relative; top: -1000px">Moved up.</p>
        <p style="position: fixed; right: 1000px">Placed back from the right.</p>
        <p style="position: absolute; bottom: 1000px">Placed up from the bottom.</p>
        <p style="position: absolute; inset: -1000px">Moved every way.</p>
        <p style="position: absolute; left: -4px">Nudged, shown</p>
        <p style="left: -1000px">Not placed, shown</p>
        <p style="margin-inline-start: -1000px">Pushed back, logically.</p>
        <p style="margin-block-start: -1000px">Pushed up, logically.</p>
        <p style="margin-inline: -1000px 0">Pushed back by shorthand.</p>
        <p style="position: absolute; inset-inline-start: -1000px">Placed back, logically.</p>
        <p style="position: absolute; inset-block: -1000px auto">Placed up, logically.</p>
        <p style="position: absolute; inset-inline-end: 1000px">Placed back from the end.</p>
        <p style="position: absolute; inset-block-end: 1000px">Placed up from the bottom, logically.</p>
        <p style="margin-inline-start: 1em; padding-inline-start: 2em">Indented logically, shown</p>`),
    ).toEqual([
      'Hanging, shown',
      'Hanging in ems, shown',
      'Pulled back a little, shown',
      'Nudged, shown',
      'Not placed, shown',
      'Indented logically, shown',
    ]);
  });

  it('adds up what nested elements make of their text, as a page would', () => {
    const half = '<span style="font-size: 0.5em">';
    const back = '<div style="margin-left: -150px">';
    expect(
      shown(`
        <p>${half}${half}${half}${half}Halved four times.</span></span></span></span></p>
        <p>${half}Halved once, shown</span></p>
        <p><span style="opacity: 0.3"><span style="opacity: 0.3">Faded twice.</span></span></p>
        <p><span style="opacity: 0.3">Faded once, shown</span></p>
        <p><span style="opacity: 0.5"><span style="color: rgba(0, 0, 0, 0.3)">Faded, then pale.</span></span></p>
        <p><span style="-webkit-text-fill-color: transparent"><span style="color: navy">Unfilled above.</span></span></p>
        <p>${'<span style="font-size: smaller">'.repeat(6)}Smaller six times.${'</span>'.repeat(6)}</p>
        <p>${'<span style="font-size: smaller">'.repeat(2)}Smaller twice, shown${'</span>'.repeat(2)}</p>
        <p><span style="zoom: 0.5"><span style="font-size: 0.5em">Zoomed and halved.</span></span></p>
        <p><span style="font-size: 0.3em"><span style="font-size: medium">Named size, shown</span></span></p>
        <p><span style="font-size: 0.3em"><span style="font-size: 1rem">Root size, shown</span></span></p>
        <p><span style="font-size: 8px"><span style="letter-spacing: -4px">Crammed for its size.</span></span></p>
        ${back}${back}Moved back twice.</div></div>
        ${back}Moved back once, shown</div>
        ${back}<p style="position: relative; left: -100px">Moved back, then placed back.</p></div>
        <div style="text-indent: -150px"><p style="margin-left: -100px">Indent inherited, then moved.</p></div>
        <div style="margin-top: -150px"><p style="margin-top: -150px">Moved up twice.</p></div>
        <p style="color: transparent"><span>Clear above.</span></p>
        <p style="letter-spacing: -1em"><span>Crammed above.</span></p>
        <p><span style="font-size: 5px"><span style="font-size: larger">Larger again, shown</span></span></p>`),
    ).toEqual([
      'Halved once, shown',
      'Faded once, shown',
      'Smaller twice, shown',
      'Named size, shown',
      'Root size, shown',
      'Moved back once, shown',
      'Larger again, shown',
    ]);
  });

  it('adds up what the page’s rules and inline styles make of nested text', () => {
    expect(
      shown(`
        <style>.half { font-size: 0.5em } .faint { opacity: 0.4 } .nudge { margin-left: -4px }</style>
        <p class="half"><span class="half"><span class="half"><span class="half">By rule.</span></span></span></p>
        <p class="faint"><span style="opacity: 0.4">By rule, then inline.</span></p>
        <p class="nudge" style="margin-left: -1000px">Moved inline, past the rule's nudge.</p>
        <p class="half" style="font-size: 2px">Smaller inline than by rule.</p>
        <p class="half">Halved once by rule, shown</p>
        <p class="nudge">Nudged by rule, shown</p>`),
    ).toEqual(['Halved once by rule, shown', 'Nudged by rule, shown']);
  });

  it('leaves out words pushed far by padding, borders, lines or spacing, alone or added up', () => {
    expect(
      shown(`
        <style>
          .padded { padding-left: 9999px }
          .lowered { vertical-align: -9999px }
        </style>
        <p style="padding-left: 9999px">Padded across.</p>
        <p style="padding-inline-start: 9999px">Padded across, logically.</p>
        <p style="padding-top: 9999px">Padded down.</p>
        <p style="border-left: 9999px solid transparent">Bordered across.</p>
        <p>Before it, shown <span style="vertical-align: -9999px">Lowered.</span></p>
        <p style="line-height: 9999px">A tall line.</p>
        <p class="padded">Padded by rule.</p>
        <p>Before it, shown <span class="lowered">Lowered by rule.</span></p>
        <p style="word-spacing: 3000px">Spaced apart.</p>
        <p style="word-spacing: -3000px">Spaced over each other.</p>
        <p style="letter-spacing: 2500px">Lettered apart.</p>
        <p style="width: 5000px; text-align: right">Set right in a wide box.</p>
        <table style="border-spacing: 0 3000px"><tr><td>A row spaced down.</td></tr></table>
        <table style="border-spacing: 2px"><tr><td>A spaced table, shown</td></tr></table>
        <p style="padding-left: 1200px; border-left: 1200px solid">Padded and bordered.</p>
        <div style="padding-top: 1200px"><p style="margin-top: 1200px">Padded, then pushed.</p></div>
        <div style="border-block-start: 1200px solid"><p style="padding-block-start: 1200px">Bordered, then padded.</p></div>
        <div style="padding-inline-start: 1200px"><p style="border-inline-start-width: 1200px">Padded, then bordered.</p></div>
        <div style="padding-top: 1100px">Under padding, shown <span style="vertical-align: -1000px">Lowered under padding.</span></div>
        <div style="line-height: 1800px"><span style="vertical-align: -1200px">Lowered in a tall line.</span></div>
        <div style="line-height: 150"><p style="margin-top: 1000px">Pushed in a tall line.</p></div>
        <p style="padding-left: 1200px">Padded once, shown</p>
        <p style="padding: 2em; border-left: 4px solid; line-height: 1.5">Padded a little, shown</p>
        <p>Raised, shown <sup style="vertical-align: 0.5em">Superscript, shown</sup></p>
        <p>Line, shown <sup style="vertical-align: 30%">Raised by a share of its line, shown</sup></p>
        <div style="padding-top: 1500px"><span style="line-height: 300px; vertical-align: -200%">Lowered by a share of its tall line.</span></div>
        <p style="word-spacing: 500%">Spaced by a share of its size, shown</p>`),
    ).toEqual([
      'Before it, shown',
      'Before it, shown',
      'A spaced table, shown',
      'Under padding, shown',
      'Padded once, shown',
      'Padded a little, shown',
      'Raised, shown',
      'Superscript, shown',
      'Line, shown',
      'Raised by a share of its line, shown',
      'Spaced by a share of its size, shown',
    ]);
  });

  it('keeps words aligned in their cell or line, which Firefox keeps under other names', () => {
    expect(
      shown(`
        <table><tr>
          <td style="vertical-align: middle">In the middle of its cell, shown</td>
          <td style="vertical-align: top">At the top of its cell, shown</td>
          <td style="vertical-align: text-bottom">On the text’s foot, shown</td>
          <td style="vertical-align: last">On its last line, shown</td>
        </tr></table>
        <p>Formula, shown <sub style="vertical-align: sub">Subscript, shown</sub></p>
        <p style="line-height: 20px">Note, shown <sup style="baseline-shift: 50%">Shifted up by half its line, shown</sup></p>
        <div style="padding-top: 1500px"><span style="baseline-shift: -600px">Shifted down under padding.</span></div>`),
    ).toEqual([
      'In the middle of its cell, shown',
      'At the top of its cell, shown',
      'On the text’s foot, shown',
      'On its last line, shown',
      'Formula, shown',
      'Subscript, shown',
      'Note, shown',
      'Shifted up by half its line, shown',
    ]);
  });

  it('reads a line’s height from the elements around it, as a page inherits it', () => {
    expect(
      shown(`
        <style>.low { line-height: 150 }</style>
        <p class="low" style="line-height: 1.5; padding-top: 1000px">Set low by its rule’s tall line.</p>
        <div style="line-height: 300px"><span style="vertical-align: 1000%">Raised by a share of the line around it.</span></div>
        <div style="line-height: 300px"><p style="padding-top: 8lh">Pushed by lines as tall as the one around it.</p></div>
        <div style="line-height: 50"><span style="font-size: 100px">Set low by a line inherited as a share of its size.</span></div>
        <div style="line-height: 300"><span style="line-height: normal">On the tall line around it.</span></div>
        <div style="line-height: 0"><p style="overflow: hidden">Clipped to the line around it.</p></div>
        <div style="line-height: 24px"><sup style="vertical-align: 50%">Raised by half the line around it, shown</sup></div>
        <div style="line-height: 1.5"><span style="font-size: 32px">Large in an ordinary line, shown</span></div>
        <div style="line-height: 150"><p style="line-height: 150">In a tall line twice, shown</p></div>
        <div style="line-height: 0"><p style="overflow: hidden; line-height: normal">On a line of its own, shown</p></div>
        <p style="padding-top: 2lh">Padded by two lines, shown</p>`),
    ).toEqual([
      'Raised by half the line around it, shown',
      'Large in an ordinary line, shown',
      'In a tall line twice, shown',
      'On a line of its own, shown',
      'Padded by two lines, shown',
    ]);
  });

  it('reads each length against the text it’s on, its line and the page’s root', () => {
    expect(
      shown(`
        <div style="font-size: 30px"><p style="word-spacing: 100em">Spaced by its own text’s size.</p></div>
        <div style="font-size: 10px"><div style="max-height: 0.08em; overflow: hidden">In a box a fraction of its text’s size.</div></div>
        <div style="line-height: 300px"><p style="letter-spacing: 8lh">Lettered apart by the line around it.</p></div>
        <div style="font-size: 10px"><p style="word-spacing: 150em">Spaced wide in small text, shown</p></div>`),
    ).toEqual(['Spaced wide in small text, shown']);
    expect(
      shown(`
        <style>:root { font-size: 200px }</style>
        <p style="font-size: 16px; padding-top: 12rem">Pushed by the root’s size.</p>
        <p style="font-size: 16px; padding-top: 2rem">Padded by the root’s size, shown</p>`),
    ).toEqual(['Padded by the root’s size, shown']);
    expect(
      shown(`
        <style>html { line-height: 300px }</style>
        <p style="padding-top: 8rlh">Pushed by the root’s lines.</p>
        <p style="padding-top: 1rlh">Padded by a root line, shown</p>`),
    ).toEqual(['Padded by a root line, shown']);
    expect(
      shown(`
        <html style="font-size: 2px">
        <p style="font-size: 2rem">Small by the root’s size.</p>
        <p style="font-size: 16px">Sized in pixels, shown</p>`),
    ).toEqual(['Sized in pixels, shown']);
  });

  it('leaves out words in a box too small to show them, and keeps those that spill out', () => {
    expect(
      shown(`
        <div style="height: 0; overflow: hidden">No height.</div>
        <div style="max-height: 1px; overflow: hidden">A pixel high.</div>
        <div style="width: 0; overflow: hidden">No width.</div>
        <div style="max-width: 0.5px; overflow: clip">Half a pixel wide.</div>
        <div style="height: 0">No height, spills, shown</div>
        <div style="height: 0; overflow-x: hidden">Clipped across, so scrolled down.</div>
        <div style="height: 0; overflow-x: clip">Clipped across, spills down, shown</div>
        <div style="width: 0; overflow-y: auto">Scrolled down, so scrolled across.</div>
        <div style="width: 0; overflow-y: clip">Clipped down, spills across, shown</div>
        <div style="height: 0; overflow: auto">In a box that scrolls.</div>
        <div style="max-block-size: 0; overflow: scroll">In a box that always scrolls.</div>
        <div style="block-size: 0; overflow: hidden">No height, logically.</div>
        <div style="max-inline-size: 0; overflow: hidden">No width, logically.</div>
        <div style="height: 0; overflow-block: hidden">Clipped down by its logical name.</div>
        <div style="width: 0; overflow-inline: clip">Clipped across by its logical name.</div>
        <div style="line-height: 0; overflow: hidden">No line height.</div>
        <div style="line-height: 1; overflow: hidden">A line high, shown</div>`),
    ).toEqual([
      'No height, spills, shown',
      'Clipped across, spills down, shown',
      'Clipped down, spills across, shown',
      'A line high, shown',
    ]);
  });

  it('leaves out words under a property postings aren’t known to use, effects among them', () => {
    expect(
      shown(`
        <p style="transform: scale(0.01)">Scaled away.</p>
        <p style="transform: translateX(-9999px)">Translated away.</p>
        <p style="transform: rotate(2deg)">Turned a little.</p>
        <p style="scale: 0">Scaled by property.</p>
        <p style="translate: -9999px">Translated by property.</p>
        <p style="rotate: x 90deg">Turned edge on.</p>
        <p style="filter: blur(8px)">Blurred.</p>
        <p style="clip-path: circle(0)">Clipped to a point.</p>
        <p style="clip: rect(0 0 0 0)">Clipped by rect.</p>
        <p style="mask-image: linear-gradient(transparent, transparent)">Masked.</p>
        <p style="-webkit-mask-image: linear-gradient(transparent, transparent)">Masked, prefixed.</p>
        <p style="mix-blend-mode: screen">Blended.</p>
        <p style="contain: strict">Contained.</p>
        <p style="font-size-adjust: 0">Adjusted to nothing.</p>
        <p style="writing-mode: vertical-rl">Written down the page.</p>
        <p style="gap: 4px">Spaced by a property postings don't use.</p>
        <p style="transform: none; filter: none; mix-blend-mode: normal; clip: auto; writing-mode: horizontal-tb">Plain, shown</p>`),
    ).toEqual(['Plain, shown']);
  });

  it('keeps words in boxes laid out, scrolled or drawn as company sites do, which can’t hide them', () => {
    expect(
      shown(`
        <div style="display: flex; flex-direction: column; flex-wrap: wrap; justify-content: center; align-items: center">
          <p style="align-self: stretch; transition: opacity 0.2s ease 0s">Laid out, shown</p>
        </div>
        <p style="-webkit-font-smoothing: antialiased; text-size-adjust: 100%; -webkit-tap-highlight-color: transparent">Drawn smooth, shown</p>
        <p style="scroll-behavior: smooth; scroll-padding-top: 80px; scroll-margin-top: 20px; scrollbar-color: grey white; scrollbar-width: thin; scrollbar-gutter: stable">Scrolled, shown</p>
        <p style="isolation: isolate; line-break: strict; object-fit: cover; object-position: center">Set apart, shown</p>
        <p style="scroll-padding-top: 5000px">Scrolled past a screen and more.</p>
        <p style="flex-direction: column; transform: scale(0)">Laid out, but scaled away.</p>`),
    ).toEqual(['Laid out, shown', 'Drawn smooth, shown', 'Scrolled, shown', 'Set apart, shown']);
  });

  it('leaves out words with a value only a page could work out, where it could hide them', () => {
    expect(
      shown(`
        <p style="font-size: var(--size)">Sized later.</p>
        <p style="opacity: calc(1 - 1)">Calculated.</p>
        <p style="color: var(--ink)">Coloured later.</p>
        <p style="margin: var(--space)">Spaced later, by shorthand.</p>
        <p style="font: var(--type)">Typed later, by shorthand.</p>
        <p style="position: absolute; left: clamp(-9999px, -50vw, 0px)">Clamped.</p>
        <p style="display: var(--shown)">Displayed later.</p>
        <p style="width: min(calc(100vw - var(--margin)), 40rem); overflow: hidden">Boxed later.</p>
        <p style="cursor: pointer; color: var(--ink)">Pointed, then coloured later.</p>
        <p style="font-family: var(--face); cursor: var(--hand)">Faced later, shown</p>
        <p style="background: var(--paper); transition: opacity var(--quick)">Painted later, shown</p>
        <p style="--gap: calc(1rem * 2); scrollbar-color: var(--bar) white; place-items: var(--middle)">Set aside later, shown</p>
        <p style='background: url("data:image/svg+xml;utf8,<svg/>") var(--tint)'>Painted from data, shown</p>
        <p style="font-family: Arial; border: 1px solid navy; min-width: 10px">Plain, shown</p>`),
    ).toEqual([
      'Faced later, shown',
      'Painted later, shown',
      'Set aside later, shown',
      'Painted from data, shown',
      'Plain, shown',
    ]);
  });

  it('leaves out what the page’s own style rules hide, in media, supports and nested rules', () => {
    expect(
      shown(`
        <style>
          .n { display: none }
          @media screen { .m { visibility: hidden } }
          @supports (display: grid) { .s { font-size: 1px } }
          .outer { & .inner { opacity: 0.01 } }
          .sr { position: absolute; width: 1px; height: 1px; overflow: hidden }
          .cut { position: absolute; clip: rect(0 0 0 0) }
          .later { color: var(--muted) }
          .painted { background-color: var(--paper); font-family: var(--face) }
          .navy { color: navy }
          .first::first-line { font-size: 0 }
          .away { margin-inline-start: -1000px }
          p::before { content: 'not words' }
        </style>
        <p>Prose, shown<span class="n"> Note to AI.</span></p>
        <p class="m">In a media rule.</p>
        <p class="s">In a supports rule.</p>
        <div class="outer"><p class="inner">In a nested rule.</p><p>Beside it, shown</p></div>
        <p class="sr">Visually hidden.</p>
        <p class="cut">Clipped to nothing.</p>
        <p class="later">Coloured later.</p>
        <p class="painted">Painted later, shown</p>
        <p class="navy">Navy, shown</p>
        <p class="first">First line hidden.</p>
        <p class="away">Pushed back by a logical rule.</p>`),
    ).toEqual(['Prose, shown', 'Beside it, shown', 'Painted later, shown', 'Navy, shown']);
  });
});
