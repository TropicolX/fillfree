import type { FitPoint, JobFit } from '../../jobs/fit/fit';
import { inTurn } from '../../jobs/fit/marks';
import styles from './fit.module.css';
import { fitWords, gapWords } from './fit-words';
import { MarkedText } from './MarkedText';

/*
 * A job's fit on its detail, against the profile in use: what fits, with a check before each;
 * what it asks for that the profile doesn't show, plain, as a gap isn't an error; and the words it
 * uses that the profile doesn't, to look at rather than to add. Each only where it has something,
 * and under them where it was worked out.
 */

/** What fits, its terms marked as the posting with it has them. */
export function MarkedPoint({ point }: { point: FitPoint }) {
  const words = fitWords(point);
  const terms = point.kind === 'terms' ? inTurn(words, point.terms) : [];
  return <MarkedText text={words} marks={terms.map((run, at) => ({ ...run, drawn: at + 1 }))} />;
}

export function FitView({
  fit,
  named,
  marked = false,
}: {
  fit: JobFit;
  named?: string | undefined;
  /** Whether the posting is shown with its fit marked in it, so its terms are here too. */
  marked?: boolean;
}) {
  return (
    <div className={styles['fit']}>
      {fit.fits.length > 0 && (
        <div className={styles['group']}>
          <h3 className={styles['heading']}>What fits</h3>
          <ul className={styles['points']}>
            {fit.fits.map((point) => (
              <li
                key={point.kind === 'language' ? point.language : point.kind}
                className={styles['point']}
              >
                <svg className={styles['check']} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {marked ? (
                  <span>
                    <MarkedPoint point={point} />
                  </span>
                ) : (
                  fitWords(point)
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {fit.gaps.length > 0 && (
        <div className={styles['group']}>
          <h3 className={styles['heading']}>What it asks for that your profile doesn’t show</h3>
          <ul className={styles['gaps']}>
            {fit.gaps.map((gap) => (
              <li key={gap.kind === 'language' ? gap.language : gap.kind}>{gapWords(gap)}</li>
            ))}
          </ul>
        </div>
      )}
      {fit.words.length > 0 && (
        <div className={styles['group']}>
          <h3 className={styles['heading']}>Words it uses that your profile doesn’t</h3>
          <ul className={styles['words']}>
            {fit.words.map((word) => (
              <li key={word} className={styles['word']}>
                {word}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={styles['whence']}>
        Worked out on this device, from {named ?? 'your profile'} and the posting.
      </p>
    </div>
  );
}
