import { useEffect, useId, useState, type RefObject } from 'react';
import styles from './settings-page.module.css';

interface Named {
  readonly id: string;
  readonly name: string;
}

/** The sections' headings in a page's column of sections, in their order. */
const headingsIn = (sections: HTMLElement): Named[] =>
  [...sections.querySelectorAll<HTMLHeadingElement>(':scope > section > h2')].map((heading) => ({
    id: heading.id,
    name: heading.textContent,
  }));

const same = (was: readonly Named[], now: readonly Named[]) =>
  was.length === now.length &&
  was.every((named, at) => named.id === now[at]?.id && named.name === now[at].name);

/** Brings a heading to the top of the window, the keyboard with it. */
function goTo(id: string) {
  const heading = document.getElementById(id);
  if (heading === null) return;
  heading.scrollIntoView({ block: 'start' });
  if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/**
 * "On this page": the page's sections by name, each a button that brings its section to the top
 * with the keyboard on its heading. Buttons, not links, as the address is the router's. Read from
 * the sections' own headings as they show, so a section shown only sometimes is named only then.
 */
export function SectionIndex({ of }: { of: RefObject<HTMLElement | null> }) {
  const label = useId();
  const [named, setNamed] = useState<readonly Named[]>([]);

  useEffect(() => {
    const sections = of.current;
    if (sections === null) return undefined;
    const read = () => {
      const now = headingsIn(sections);
      setNamed((was) => (same(was, now) ? was : now));
    };
    read();
    const watching = new MutationObserver(read);
    watching.observe(sections, { childList: true });
    return () => {
      watching.disconnect();
    };
  }, [of]);

  return (
    <nav className={styles['index']} aria-labelledby={label}>
      <p id={label} className={styles['label']}>
        On this page
      </p>
      <ul className={styles['names']}>
        {named.map(({ id, name }) => (
          <li key={id}>
            <button
              type="button"
              className={styles['name']}
              onClick={() => {
                goTo(id);
              }}
            >
              {name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
