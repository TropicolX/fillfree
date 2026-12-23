import { useState, type ReactNode } from 'react';
import { at, type Stagger } from './moment';
import moment from './moment.module.css';

/**
 * Where a card that needs the person rises in as paper (`moment.module.css`, `.paper`): whole, while what's on it
 * fades in. Once it has arrived, it says so, and what the card adds to itself after that shows at
 * once, not with a fade of its own as if the card were only now arriving.
 */
export function Paper({
  className,
  stagger,
  children,
}: {
  className?: string | undefined;
  /** How many staggers in it waits, where it waits its turn. */
  stagger?: Stagger | undefined;
  children: ReactNode;
}) {
  const [arrived, setArrived] = useState(false);
  const done = (event: { target: EventTarget; currentTarget: EventTarget }) => {
    if (event.target === event.currentTarget) setArrived(true);
  };
  return (
    <div
      className={`${className ?? ''} ${moment['paper'] ?? ''}`.trim()}
      {...(stagger === undefined ? {} : at(stagger))}
      {...(arrived && { 'data-arrived': true })}
      onAnimationEnd={done}
    >
      {children}
    </div>
  );
}
