import type { CSSProperties, ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { ErrorCode, type Shown } from '../../errors/Failure';
import { MakeRoom } from '../../errors/MakeRoom';
import { Filling } from '../../ui/components/Brand';
import { Button, ButtonLink } from '../../ui/components/Button';
import { DrawnCheck } from '../../ui/components/DrawnCheck';
import styles from './followed.module.css';
import { PickModel } from './PickModel';
import type { Standing } from './use-way-in';
import type { Does, Going, WayOn, WayStep } from './way-in';

/**
 * How it's drawn: a step of setup's, on its own white card; a row's, in a page's list or the side
 * panel, with no card of its own; or the same on a brand ground, in the ground's white, its words
 * all in lower case and its button the ground's own.
 */
export type FollowedSize = 'step' | 'row' | 'brand';

/** What stands before a step: done, going on, or to come. Only the one going on moves. */
function Mark({ is, done }: { is: 'done' | 'now' | 'next'; done: number | undefined }) {
  if (is === 'done') return <DrawnCheck />;
  if (is === 'next') return <i className={styles['next']} />;
  if (done === undefined) return <Filling on="pill" />;
  return (
    <i className={styles['known']} style={{ '--done': String(done) } as CSSProperties}>
      <i />
    </i>
  );
}

/** What's theirs to do for the step going on: its one main button, then a quiet one to do it over. */
function Press({
  press: { words, isAgain, href, onPress },
  size,
}: {
  press: NonNullable<Going['press']>;
  size: FollowedSize;
}) {
  const variant = isAgain ? 'secondary' : size === 'brand' ? 'cta' : 'primary';
  return href === undefined ? (
    <Button variant={variant} onPress={onPress}>
      {words}
    </Button>
  ) : (
    <ButtonLink variant={variant} href={href} onPress={onPress}>
      {words}
    </ButtonLink>
  );
}

/**
 * A way in being followed (DESIGN.md section 7, "An AI connected, followed"): its steps down the
 * page, what there is to say of the one going on, and "Stop". It's in the place of what was
 * pressed, so there's one thing to look at. `useWayIn` says each step aloud, so nothing here does.
 */
export function Followed({
  now: { way, at, small, done, show, choosing, press, help },
  size,
  onStop,
}: {
  now: Omit<Standing & { is: 'going' }, 'is' | 'way'> & {
    way: { steps: readonly Pick<WayStep, 'words'>[] };
  };
  size: FollowedSize;
  onStop: () => void;
}) {
  return (
    <div className={styles['followed']} data-size={size}>
      <ol className={styles['steps']}>
        {way.steps.map(({ words }, step) => {
          const is = step < at ? 'done' : step === at ? 'now' : 'next';
          return (
            <li key={words} data-is={is} {...(is === 'now' ? { 'aria-current': 'step' } : {})}>
              <span className={styles['mark']} aria-hidden="true">
                {/* Its turn to the person, it's filled and still. */}
                <Mark
                  is={is}
                  done={choosing !== undefined || press?.isAgain === false ? 1 : done}
                />
              </span>
              <span>
                {words}
                {is === 'done' && <VisuallyHidden>, done</VisuallyHidden>}
              </span>
              {is === 'now' && small !== undefined && <small>{small}</small>}
              {is === 'now' && choosing !== undefined && <PickModel {...choosing} />}
            </li>
          );
        })}
      </ol>
      <div className={styles['ways']}>
        {show !== undefined && (
          <Button variant="secondary" onPress={show}>
            Show me the tab
          </Button>
        )}
        {press !== undefined && <Press press={press} size={size} />}
        {help !== undefined && (
          <ButtonLink variant="link" href={help.href} target="_blank">
            {help.words}
          </ButtonLink>
        )}
        <Button variant="link" onPress={onStop}>
          Stop
        </Button>
      </div>
    </div>
  );
}

/** One way on: the first is the button, the rest are quieter. */
function On({ way, first, on }: { way: WayOn; first: 'primary' | 'cta' | undefined; on: OnEach }) {
  const variant = first ?? 'link';
  return 'href' in way ? (
    <ButtonLink variant={variant} href={way.href} target="_blank">
      {way.words}
    </ButtonLink>
  ) : (
    <Button variant={variant} onPress={() => on[way.does]?.()}>
      {way.words}
    </Button>
  );
}

/** What each way on does here. One that's left out isn't offered. */
type OnEach = Partial<Record<Does, () => void>>;

/**
 * How a way in ended without an answer, where its steps were: what happened, what's safe, one
 * button and one link, and its code last. Calm where somebody said no: nothing went wrong. What puts
 * it right, where that's more than words, is the place's to give (`children`).
 */
export function Ended({
  now: { ending },
  size,
  on,
  wayOut,
  children,
  ...shown
}: Shown & {
  now: Standing & { is: 'ended' };
  size: FollowedSize;
  on: OnEach;
  /** What there is to do without it, last, where the place has nothing else on it by now. */
  wayOut?: { words: string; onPress: () => void };
  children?: ReactNode;
}) {
  const ways = ending.ways.filter((way) => 'href' in way || on[way.does] !== undefined);
  const also = ways.flatMap((way) => ('also' in way ? [way.also] : []));
  return (
    <div
      className={styles['ended']}
      data-size={size}
      {...(ending.isCalm === true ? { 'data-calm': '' } : {})}
    >
      <p className={styles['title']}>{ending.title}</p>
      <p className={styles['why']}>{[ending.body, ...also].join(' ')}</p>
      {children}
      <MakeRoom code={ending.code} {...shown} />
      <div className={styles['ways']}>
        {ways.map((way, index) => (
          <On
            key={way.words}
            way={way}
            first={index > 0 ? undefined : size === 'brand' ? 'cta' : 'primary'}
            on={on}
          />
        ))}
        {wayOut !== undefined && (
          <Button variant="link" onPress={wayOut.onPress}>
            {wayOut.words}
          </Button>
        )}
      </div>
      {ending.code !== undefined && (
        <ErrorCode error={{ code: ending.code }} lowercase={size === 'brand'} {...shown} />
      )}
    </div>
  );
}
