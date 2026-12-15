import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { Chevron } from '../feed/FilterPill';
import { STAGE_NAMES } from './board';

/**
 * "Move", whose menu lists the other six stages: a link on a card, and on an application's page a
 * secondary pill with a chevron, as a job detail's ways are buttons.
 */
export function MoveMenu({
  id,
  title,
  stage,
  onMove,
  look = 'link',
}: {
  id: string;
  /** The application as its card names it, for the button's label. */
  title: string;
  /** The stage it's at, left out of the menu. */
  stage: Stage;
  onMove: (id: string, to: Stage) => void;
  look?: 'link' | 'pill';
}) {
  const others = STAGES.filter((each) => each !== stage);
  return (
    <MenuTrigger>
      <Button variant={look === 'pill' ? 'secondary' : 'link'} aria-label={`Move: ${title}`}>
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
            items: others.map((each) => ({ id: each, label: STAGE_NAMES[each] })),
          },
        ]}
        onAction={(picked) => {
          const to = others.find((each) => each === picked);
          if (to !== undefined) onMove(id, to);
        }}
      />
    </MenuTrigger>
  );
}
