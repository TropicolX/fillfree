import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Stage } from '../../tracker/record';
import { type CompanyLogos, CompanyLogosFrom } from '../company-logos';
import { BoardSection } from './BoardSection';
import type { Card } from './board';
import type { Moving } from './board-moves';

/* The companies' logos on the tracker's cards, over made-up applications. */

/** The smallest WebP file there is, one clear pixel. */
const IMAGE = 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const NOW = new Date(2026, 11, 12, 14, 0).getTime();

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

it.each<Stage>(['applied', 'rejected'])(
  'are on the tiles of those that are %s, each by its employer',
  (stage) => {
    const had = { images: [IMAGE], of: { 'lever:harbour': 0 } };
    const logos: CompanyLogos = {
      now: () => had,
      want: () => undefined,
      subscribe: () => () => undefined,
    };
    const card = (id: string, employers: readonly string[]): Card => ({
      ...{ id, stage, title: `Harbour Pilot ${id}`, company: 'Harbour Ferries', employers },
      ...{ day: { sent: true, at: NOW }, came: NOW, due: [] },
    });
    const place = document.createElement('main');
    document.body.append(place);
    root = createRoot(place);
    const cards = [card('1', ['ashby:harbour', 'lever:harbour']), card('2', ['ashby:harbour'])];
    const board = createElement(BoardSection, { cards, now: NOW, moving: {} as Moving });
    flushSync(() =>
      root?.render(createElement(CompanyLogosFrom.Provider, { value: logos }, board)),
    );
    const tiles = [...place.querySelectorAll<HTMLElement>('[data-has]')];
    expect(tiles.map((tile) => tile.dataset['has'])).toEqual(['logo', 'initials']);
    expect(tiles[0]?.querySelector('img')?.src).toBe(`data:image/webp;base64,${IMAGE}`);
  },
);
