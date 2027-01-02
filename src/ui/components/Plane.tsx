import type { Ref } from 'react';
import styles from './plane.module.css';

/*
 * An application that's sent folds into a paper plane and goes (DESIGN.md section 5.4). The sheet
 * draws in to the plane's own size, its two top corners fold in, and the same pieces of paper become
 * the plane: each has as many points folded as flown, so the one shape turns into the other.
 */

/** The size of the sheet the plane is folded from, as `plane.module.css` draws it. */
const FOLDED = { width: 100, height: 132 };

const BOTH = 'cubic-bezier(0.65, 0, 0.35, 1)';

/** How long after it's thrown it's taken as gone, and what it leaves behind can change. */
const GONE_AFTER = 360;

/** The plane's pieces, unseen over the sheet they're folded from until it's sent. */
export function Fold({ ref }: { ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={styles['fold']} aria-hidden="true">
      <b className={styles['near']} />
      <b className={styles['far']} />
      <b className={styles['keel']} />
      <u className={styles['one']} />
      <u className={styles['two']} />
    </div>
  );
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Folds `paper` into the plane `fold` draws and sends it off up to the right. Resolves as it leaves,
 * when what it was counted in can change; the sheet stays unseen, for whoever sent it to take away or
 * bring back. With less motion the sheet is simply gone. `size` is how much bigger than a small
 * application's the plane is, for a whole form.
 */
export async function send(
  paper: HTMLElement,
  fold: HTMLElement,
  { size = 1 }: { size?: number } = {},
): Promise<void> {
  if (still()) {
    paper.style.visibility = 'hidden';
    return;
  }
  const played: Animation[] = [];
  const to = (
    part: Element,
    frames: Keyframe[],
    duration: number,
    easing = BOTH,
    delay = 0,
  ): Promise<unknown> => {
    const each = part.animate(frames, { duration, delay, easing, fill: 'both' });
    played.push(each);
    // Taken off the page as it goes, there's nothing left to wait for.
    return each.finished.catch(() => undefined);
  };
  const piece = (name: string) => fold.querySelectorAll(`.${CSS.escape(styles[name] ?? '')}`);
  fold.style.scale = String(size);
  // 1. What's on the sheet goes, and it draws in to the plane's own size, over the plane.
  for (const inside of paper.children) {
    void to(inside, [{ opacity: 1 }, { opacity: 0 }], 160, 'linear');
  }
  const middle = (part: HTMLElement) => ({
    x: part.offsetLeft + part.offsetWidth / 2,
    y: part.offsetTop + part.offsetHeight / 2,
  });
  const from = middle(paper);
  const over = middle(fold);
  const drawn = [
    `translate(${String(over.x - from.x)}px, ${String(over.y - from.y)}px)`,
    `scale(${String((FOLDED.width * size) / paper.offsetWidth)}, ${String((FOLDED.height * size) / paper.offsetHeight)})`,
  ].join(' ');
  await to(paper, [{ transform: 'none' }, { transform: drawn }], 280);
  fold.style.visibility = 'visible';
  paper.style.visibility = 'hidden';
  // 2. Its two top corners fold in, each turning over as it goes.
  const corner = (name: string, axis: string, turn: number, delay: number) =>
    to(
      piece(name)[0] ?? fold,
      [
        { transform: `rotate3d(${axis}, 0, 0deg)` },
        { transform: `rotate3d(${axis}, 0, ${String(turn)}deg)` },
      ],
      280,
      BOTH,
      delay,
    );
  fold.dataset['folding'] = '';
  await Promise.all([corner('one', '-1, 1', 180, 0), corner('two', '1, 1', -180, 80)]);
  // 3. It folds along its middle into a plane, tipping back as it's drawn to throw.
  fold.dataset['flown'] = '';
  for (const each of fold.querySelectorAll('u')) {
    void to(each, [{ opacity: 1 }, { opacity: 0 }], 140, 'linear');
  }
  const tipped = 'translate(-16px, 12px) rotate(5deg)';
  await to(fold, [{ transform: 'none' }, { transform: tipped }], 460);
  // 4. It goes.
  const away = to(
    fold,
    [{ transform: tipped }, { transform: 'translate(900px, -470px) rotate(-8deg) scale(0.8)' }],
    760,
    'cubic-bezier(0.5, 0, 0.8, 0.5)',
  );
  void away.then(() => {
    fold.style.visibility = '';
    delete fold.dataset['folding'];
    delete fold.dataset['flown'];
    for (const each of played) each.cancel();
  });
  await new Promise((resolve) => {
    setTimeout(resolve, GONE_AFTER);
  });
}
