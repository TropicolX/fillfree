import { useMemo, useState, type ReactNode } from 'react';
import {
  Autocomplete,
  Dialog,
  DialogTrigger,
  ListBox,
  ListBoxItem,
  Popover,
  VisuallyHidden,
} from 'react-aria-components';
import { EVERYWHERE, type BoardIndex } from '../../job-board/places';
import { figure } from '../../lib/written-in';
import { Button } from '../../ui/components/Button';
import { ChoiceBox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import select from '../../ui/components/select.module.css';
import {
  placesFound,
  placesToChoose,
  samePlaces,
  tickedNow,
  type PlaceOffered,
} from './board-places';
import styles from './places-popover.module.css';
import search from './search.module.css';
import { SearchMark } from './SearchBar';

/*
 * Every country the job board has jobs in, to tick (DESIGN 7, "The job board on the Jobs page",
 * the full list): under whatever opens it, the card's "More countries", the head's countries or
 * Settings. Whichever way it closes, what's ticked is what they have, so one download follows and
 * not one a tick.
 */

export function PlacesPopover({
  index,
  chosen,
  onChoose,
  children,
}: {
  index: BoardIndex;
  chosen: readonly string[];
  onChoose: (places: readonly string[]) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  // What's ticked while it's open, in the order it was.
  const [ticked, setTicked] = useState<readonly string[]>(chosen);
  return (
    <DialogTrigger
      onOpenChange={(open) => {
        if (open) setTicked(chosen);
        else if (!samePlaces(ticked, chosen)) onChoose(ticked);
      }}
    >
      {children}
      <Popover
        className={`${search['popover'] ?? ''} ${styles['popover'] ?? ''}`}
        placement="bottom start"
      >
        <Dialog aria-label="Where you’d work" className={search['panel']}>
          {({ close }) => (
            <PlacesPanel
              index={index}
              first={chosen}
              ticked={ticked}
              onTicked={setTicked}
              close={close}
            />
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** The list and its search, drawn afresh each time it opens. */
function PlacesPanel({
  index,
  first,
  ticked,
  onTicked,
  close,
}: {
  index: BoardIndex;
  /** The ones ticked as it opened, which lead: one ticked since stays where it is. */
  first: readonly string[];
  ticked: readonly string[];
  onTicked: (places: readonly string[]) => void;
  close: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [led] = useState(first);
  const places = useMemo(() => placesToChoose(index, led), [index, led]);
  const all = ticked.includes(EVERYWHERE);
  // What "Everywhere" took the place of, for when it's unticked: a press of it costs no choices.
  const [before, setBefore] = useState<readonly string[]>([]);
  const tick = (keys: readonly string[]) => {
    const now = tickedNow(ticked, keys);
    if (!all && now.includes(EVERYWHERE)) setBefore(ticked);
    onTicked(all && now.length === 0 ? before : now);
  };
  return (
    <>
      <Autocomplete inputValue={typed} onInputChange={setTyped}>
        <div className={styles['find']}>
          <Field
            label="Find a country"
            start={<SearchMark />}
            finds
            // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a panel they opened
            autoFocus
          />
        </div>
        <ListBox
          aria-label="Countries"
          className={styles['list']}
          items={placesFound(places, typed)}
          selectionMode="multiple"
          escapeKeyBehavior="none"
          selectedKeys={ticked}
          onSelectionChange={(keys) => {
            if (keys !== 'all') tick([...keys].map(String));
          }}
          renderEmptyState={() => (
            <p className={styles['none']}>No country by that name has software jobs right now.</p>
          )}
        >
          {(place) => <PlaceRow place={place} />}
        </ListBox>
      </Autocomplete>
      <div className={styles['foot']}>
        <p className={styles['line']}>
          {all
            ? 'Every country’s jobs, and new countries as they come.'
            : 'Remote jobs open to the ones you tick come too.'}
        </p>
        <Button variant="secondary" onPress={close}>
          Done
        </Button>
      </div>
    </>
  );
}

function PlaceRow({ place }: { place: PlaceOffered }) {
  return (
    <ListBoxItem
      id={place.id}
      textValue={place.name}
      className={`${select['item'] ?? ''} ${place.id === EVERYWHERE ? (styles['everywhere'] ?? '') : ''}`}
    >
      {({ isSelected }) => (
        <>
          <ChoiceBox isSelected={isSelected} />
          <span className={select['itemLabel']}>{place.name}</span>
          <span className={styles['jobs']}>
            {figure(place.jobs)}
            <VisuallyHidden elementType="span">
              {place.jobs === 1 ? ' job' : ' jobs'}
            </VisuallyHidden>
          </span>
        </>
      )}
    </ListBoxItem>
  );
}
