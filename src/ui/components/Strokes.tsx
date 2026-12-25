import { useState } from 'react';
import type { Landing } from './DraftLanding';
import lands from './landing.module.css';

/** The first lines of a draft, as many as an empty box has room for with some to spare. */
const STROKES = [0, 1, 2, 3];

/**
 * An empty box waiting for a draft (DESIGN 7, "A story's waits show the story"): strokes of the
 * highlighter where its first lines will be, one after another and then still, which go as the
 * draft is written over them. The card says it's being written, so they're only seen. Over the box,
 * drawn as the box is by its own class (`look`).
 */
export function Strokes({
  awaits,
  landing,
  look,
}: {
  /** Whether a draft is on its way into the box, with nothing in it. */
  awaits: boolean;
  landing: Landing;
  look: string;
}) {
  // There while a draft is waited for, and as it's written in where it was waited for here.
  const [there, setThere] = useState(awaits);
  const stays = awaits || (there && landing.on === 'writing');
  if (there !== stays) setThere(stays);
  if (!stays) return null;
  return (
    <div
      aria-hidden="true"
      data-strokes={awaits ? 'waiting' : 'going'}
      className={`${look} ${lands['over'] ?? ''} ${lands['strokes'] ?? ''}`}
    >
      {STROKES.map((at) => (
        <span key={at} className={lands['stroke']} data-at={at} />
      ))}
    </div>
  );
}
