import { useEffect, useRef } from 'react';
import type { PlantedInstruction } from '../../ai/planted-instructions';
import { hookKey } from '../../research/ai-hooks';
import type { Hook } from '../../research/hooks';
import { Checkbox } from '../../ui/components/Choice';
import styles from '../../ui/components/tap-card.module.css';
import { plantedWords } from '../feed/read-words';
import { MOST_SHOWN } from '../WrittenForAnAI';

/*
 * What the why card's sources of hooks share (DESIGN 6): the list to tick, the lines found written
 * for an AI, and the line that takes the keyboard as a source's button goes.
 */

/** What the first list of hooks to come says once, after where it's from. */
export const NOTE = 'Only what you tick goes in your answer.';

/** The site a page is on, as people say it: its host, without "www.". */
export const siteOfPage = (page: string): string => {
  try {
    return new URL(page).hostname.replace(/^www\./, '');
  } catch {
    return page;
  }
};

/**
 * Hooks to tick, one a row, as each source lists them. A hook their AI found is its few words
 * over the passage it rests on; one in the company's own words is that sentence in quotes. A hook
 * a web search found says the site it's on after the passage, as a search's pages are anyone's.
 */
export function HookList({
  hooks,
  labelledBy,
  describedBy,
  ticked,
  onTick,
}: {
  hooks: readonly Hook[];
  labelledBy: string;
  describedBy: string;
  ticked: ReadonlySet<string>;
  onTick: (key: string, on: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={styles['hooks']}
    >
      {hooks.map((hook) => {
        const { words, passage } = hook;
        const theirs = words === passage;
        const site = hook.source === 'search' ? siteOfPage(hook.page) : undefined;
        const under = theirs
          ? site === undefined
            ? undefined
            : `On ${site}.`
          : `“${passage}”${site === undefined ? '' : ` on ${site}`}`;
        return (
          <Checkbox
            key={words}
            long
            isSelected={ticked.has(hookKey(words))}
            onChange={(on) => {
              onTick(hookKey(words), on);
            }}
            {...(under === undefined ? {} : { description: under })}
          >
            {theirs ? `“${words}”` : words}
          </Checkbox>
        );
      })}
    </div>
  );
}

/**
 * The lines found written for an AI in a source's pages, shown and never followed (SPEC 2.4): a
 * lead line for each site they're on, over its lines, each once, in curly quotes. `on` names the
 * site a page is on: the company's domain for its own site's pages.
 */
export function PlantedLines({
  planted,
  on = siteOfPage,
}: {
  planted: readonly PlantedInstruction[];
  on?: (page: string) => string;
}) {
  const bySite = new Map<string, Set<string>>();
  for (const { source, sentence } of planted) {
    const site = on(source);
    bySite.set(site, (bySite.get(site) ?? new Set()).add(sentence));
  }
  return [...bySite].map(([site, sentences]) => (
    <Planted
      key={site}
      lead={
        sentences.size === 1
          ? `A line on ${site} is written for an AI. fillfree didn’t follow it:`
          : `Lines on ${site} are written for an AI. fillfree didn’t follow them:`
      }
      sentences={[...sentences]}
    />
  ));
}

/**
 * The lines in the job's posting written for an AI, which their AI read for its hooks: under
 * "From their job posting." as a site's sit under its own, each once, three at most.
 */
export function PostingPlanted({ planted }: { planted: readonly PlantedInstruction[] }) {
  const sentences = [...new Set(planted.map(({ sentence }) => sentence))].slice(0, MOST_SHOWN);
  if (sentences.length === 0) return null;
  return <Planted lead={plantedWords(sentences.length)} sentences={sentences} />;
}

/** One source's lines written for an AI: their lead line, then each in curly quotes. */
function Planted({ lead, sentences }: { lead: string; sentences: readonly string[] }) {
  return (
    <div className={styles['planted']}>
      <p className={styles['from']}>{lead}</p>
      {sentences.map((sentence) => (
        <p key={sentence} className={styles['from']}>
          “{sentence}”
        </p>
      ))}
    </div>
  );
}

/**
 * A source's line, which takes the keyboard as its button goes, once pressed: only where focus
 * went with the button, not where the person has moved it since. `pressed` is called on the press.
 */
export function useLineAfterPress(step: string) {
  const line = useRef<HTMLParagraphElement>(null);
  const wasPressed = useRef(false);
  useEffect(() => {
    if (step === 'ask' || !wasPressed.current) return;
    wasPressed.current = false;
    if (document.activeElement === null || document.activeElement === document.body) {
      line.current?.focus();
    }
  }, [step]);
  return {
    line,
    pressed: () => {
      wasPressed.current = true;
    },
  };
}
