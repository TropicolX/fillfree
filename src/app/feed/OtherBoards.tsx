import { useId } from 'react';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { otherBoards, type BoardSearch, type PostsSearch } from '../../jobs/other-boards';
import type { JobSearch } from '../../jobs/search';
import { Button, ButtonLink } from '../../ui/components/Button';
import styles from './search.module.css';

/*
 * The Jobs page's search on the boards fillfree doesn't read: "Search other boards" in the count
 * line opens a small panel of links, the big boards' job searches and posts saying someone's
 * hiring, each in a new tab. fillfree never reads what they open.
 */

const BOARD_NAMES: Record<BoardSearch['board'], string> = {
  linkedin: 'LinkedIn',
  indeed: 'Indeed',
  wellfound: 'Wellfound',
  workatastartup: 'Work at a Startup',
};
const SITE_NAMES: Record<PostsSearch['site'], string> = { linkedin: 'LinkedIn', x: 'X' };

/** A link to a page elsewhere, in a new tab, read aloud as what it opens. */
function Elsewhere({ href, said, children }: { href: string; said: string; children: string }) {
  return (
    <li>
      <ButtonLink
        variant="secondary"
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={`${said}, opens in a new tab`}
      >
        {children}
      </ButtonLink>
    </li>
  );
}

export function OtherBoards({
  search,
  country,
}: {
  search: JobSearch;
  /** The profile's country, for Indeed's site where the search names none. */
  country?: string | undefined;
}) {
  const title = useId();
  const { jobs, posts } = otherBoards(search, country === undefined ? {} : { country });
  return (
    <DialogTrigger>
      <Button variant="link">Search other boards</Button>
      <Popover
        className={`${styles['popover'] ?? ''} ${styles['boardsPopover'] ?? ''}`}
        placement="bottom start"
      >
        <Dialog aria-labelledby={title} className={styles['panel']}>
          <div className={styles['boardsLead']}>
            <h2 id={title} className={styles['boardsTitle']}>
              Your search on other boards
            </h2>
            <p className={styles['boardsLine']}>
              Each opens in a new tab, with your search where the board takes it. fillfree doesn’t
              read those pages.
            </p>
          </div>
          <section className={styles['boardsGroup']} aria-labelledby={`${title}-jobs`}>
            <h3 id={`${title}-jobs`} className={styles['boardsTitle']}>
              Jobs
            </h3>
            <ul className={styles['boardsLinks']}>
              {jobs.map(({ board, href }) => (
                <Elsewhere key={board} href={href} said={`Jobs on ${BOARD_NAMES[board]}`}>
                  {BOARD_NAMES[board]}
                </Elsewhere>
              ))}
            </ul>
          </section>
          <section className={styles['boardsGroup']} aria-labelledby={`${title}-posts`}>
            <div className={styles['boardsLead']}>
              <h3 id={`${title}-posts`} className={styles['boardsTitle']}>
                Posts saying they’re hiring
              </h3>
              <p className={styles['boardsLine']}>
                {posts === undefined
                  ? 'Type a role or company to look for these.'
                  : 'Fewer people answer a post than a listing.'}
              </p>
            </div>
            {posts !== undefined && (
              <ul className={styles['boardsLinks']}>
                {posts.map(({ site, href }) => (
                  <Elsewhere
                    key={site}
                    href={href}
                    said={`Posts on ${SITE_NAMES[site]} saying they’re hiring`}
                  >
                    {SITE_NAMES[site]}
                  </Elsewhere>
                ))}
              </ul>
            )}
          </section>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
