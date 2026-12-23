import { useCallback, useRef } from 'react';
import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { Chevron } from '../feed/FilterPill';
import { STAGE_NAMES } from './board';

/*
 * What React Aria sends from a button as it gives focus back to it, once the menu the button
 * opened closes. A list catches it from inside one of its items and puts focus on the item, which
 * on the board is the card. Stopped at "Move", focus goes back to the button, as a menu's does.
 * Cancelled, focus isn't given back at all.
 */
const GIVEN_BACK = 'react-aria-focus-scope-restore';

/**
 * "Move", whose menu lists the seven stages, the one it's at marked "now": a link on a card, and
 * on an application's page, its head's main way, the brand ground's white pill with a chevron
 * (DESIGN 7, "A thing's head").
 */
export function MoveMenu({
  id,
  title,
  stage,
  onMove,
  look = 'link',
  leaves = false,
}: {
  id: string;
  /** The application as its card names it, for the button's label. */
  title: string;
  /** The stage it's at, marked in the menu and not to be picked. */
  stage: Stage;
  onMove: (id: string, to: Stage) => void;
  look?: 'link' | 'pill';
  /**
   * A stage picked takes it away, as a card leaves its column for another, focus going with it.
   * "Move" then gets no focus back: given it, the column it's leaving holds focus, and once the
   * card has gone React Aria puts that focus on the column itself, or the card next to it, after
   * the moved card has taken it.
   */
  leaves?: boolean;
}) {
  const picked = useRef(false);
  const keepFocusBack = useCallback((button: HTMLButtonElement | null) => {
    if (button === null) return;
    const stop = (event: Event) => {
      event.stopPropagation();
      if (picked.current) event.preventDefault();
      picked.current = false;
    };
    button.addEventListener(GIVEN_BACK, stop);
    return () => {
      button.removeEventListener(GIVEN_BACK, stop);
    };
  }, []);
  return (
    <MenuTrigger>
      <Button
        ref={keepFocusBack}
        variant={look === 'pill' ? 'cta' : 'link'}
        aria-label={`Move: ${title}`}
      >
        Move
        {look === 'pill' && <Chevron />}
      </Button>
      <Menu
        label="Move to"
        // The card's link sits at the end of its row, the page's pill at the start of its own.
        align={look === 'link' ? 'end' : 'start'}
        items={[
          {
            title: 'Move to',
            items: STAGES.map((each) => ({ id: each, label: STAGE_NAMES[each] })),
          },
        ]}
        current={stage}
        onAction={(chosen) => {
          const to = STAGES.find((each) => each === chosen && each !== stage);
          if (to === undefined) return;
          picked.current = leaves;
          onMove(id, to);
        }}
      />
    </MenuTrigger>
  );
}
