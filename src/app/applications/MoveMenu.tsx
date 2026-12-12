import { STAGES, type Stage } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { STAGE_NAMES } from './board';

/** "Move", whose menu lists the other six stages, on a card and on an application's page. */
export function MoveMenu({
  id,
  title,
  stage,
  onMove,
}: {
  id: string;
  /** The application as its card names it, for the button's label. */
  title: string;
  /** The stage it's at, left out of the menu. */
  stage: Stage;
  onMove: (id: string, to: Stage) => void;
}) {
  const others = STAGES.filter((each) => each !== stage);
  return (
    <MenuTrigger>
      <Button variant="link" aria-label={`Move: ${title}`}>
        Move
      </Button>
      <Menu
        label="Move to"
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
