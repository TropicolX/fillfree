import feed from './feed/feed.module.css';

/* A way back from what a page opens to the page, as a job's detail has it. */

/** A link back, with its chevron. */
export function Back({ to, children }: { to: string; children: string }) {
  return (
    <a className={feed['back']} href={to}>
      <svg className={feed['chevron']} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span data-words>{children}</span>
    </a>
  );
}
