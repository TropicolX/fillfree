import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button as AriaButton, RadioButton, RadioField, RadioGroup } from 'react-aria-components';
import {
  CHOICES,
  COUNTRY_CODES,
  countryCodeOf,
  countryName,
  regionCodeOf,
  regionLabel,
  REGIONS,
} from '../../bank/standing';
import { Button } from '../../ui/components/Button';
import { ComboBox } from '../../ui/components/ComboBox';
import { FieldMessage } from '../../ui/components/Field';
import moment from '../../ui/components/moment.module.css';
import { elsewhere } from '../../ui/components/Pills';
import pills from '../../ui/components/pills.module.css';
import { showToast } from '../../ui/components/Toast';
import { keysFor } from './AnswerCard';
import { CardFoot } from './CardFoot';
import type { WorkRow } from './work-rights';
import card from './answer-once.module.css';
import styles from './work-rights.module.css';

/**
 * Every country, by its name, to find by typing: "Nigeria", "United Kingdom". The EU and EEA is
 * among them, by how many countries it is, so one row can say what's true of all 30.
 */
const COUNTRIES = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return [
    ...COUNTRY_CODES.map((code) => ({ id: code, label: names.of(code) ?? code })),
    ...Object.entries(REGIONS).map(([code, region]) => ({
      id: code,
      label: region === undefined ? code : regionLabel(region),
    })),
  ].sort((one, other) => one.label.localeCompare(other.label, 'en'));
})();

/** A row's name: "United Kingdom", "EU and EEA". */
const nameOf = (code: string) =>
  REGIONS[code]?.name ?? COUNTRIES.find(({ id }) => id === code)?.label ?? code;

/** The countries a list of rows answers for: each row's, and a region's members. */
const covered = (rows: readonly WorkRow[]) =>
  new Set(rows.flatMap(({ country }) => [country, ...(REGIONS[country]?.members ?? [])]));

/** Text as the list compares it: no accents, no case. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * Why a country looked for isn't offered, when it's on the list already, by its own row or a
 * region's, found as the list finds one, by any part of its name: "Germany is in the EU and EEA,
 * already on your list."
 */
function listedAlready(rows: readonly WorkRow[], typed: string): string | undefined {
  const looked = plain(typed);
  if (looked === '') return undefined;
  const listed = covered(rows);
  const found = COUNTRIES.find(({ id, label }) => listed.has(id) && plain(label).includes(looked));
  if (found === undefined) return undefined;
  const region = rows.find(({ country }) => REGIONS[country]?.members.includes(found.id) === true);
  return region === undefined || rows.some(({ country }) => country === found.id)
    ? `${nameOf(found.id)} is already on your list.`
    : `${nameOf(found.id)} is in the ${nameOf(region.country)}, already on your list.`;
}

/** The countries still offered whose names hold what's typed, as the list finds them. */
const matching = (rows: readonly WorkRow[], typed: string) => {
  const looked = plain(typed);
  const listed = covered(rows);
  return COUNTRIES.filter(({ id, label }) => !listed.has(id) && plain(label).includes(looked));
};

const ANSWERS = (['yes', 'later'] as const).map((id) => ({ id, words: CHOICES.work[id] }));

/** How many rows have number keys: as many as the nine digits give both answers of. */
const KEYED_ROWS = Math.floor(9 / ANSWERS.length);

/**
 * "Where can you already work?" (SPEC 4.1, step 5): a row a country, each answered "no
 * sponsorship needed" or "I'll need sponsorship later", starting from `start`. More are found by
 * typing; a row can be taken off. Nothing is chosen for them: it's a legal answer, theirs to give.
 * The answers are pills numbered down the rows, and a number key chooses its own, as on the
 * step's other cards; it's kept only by "Save", or by Enter from the answer.
 * "Save" keeps the rows once each has its answer, or none, and says which still needs one.
 * Still, it's a picture of the card just saved, as it looked: no heading to find.
 */
export function WorkRights({
  start,
  question,
  onSave,
  onLater,
  laterWords,
  unsaved,
  still = false,
}: {
  start: readonly WorkRow[];
  question: RefObject<HTMLHeadingElement | null> | undefined;
  onSave: (rows: { country: string; choice: 'yes' | 'later' }[]) => void;
  onLater: () => void;
  /** Its words, which are "Keep my answer" when the card is brought back to change them. */
  laterWords?: string | undefined;
  /** That the rows weren't saved, and the way to try again. */
  unsaved?: ReactNode;
  still?: boolean;
}) {
  const [rows, setRows] = useState<readonly WorkRow[]>(start);
  // The rows "Save" found unanswered, each told so until it's answered or taken off.
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  // The country just added, which drops in.
  const [added, setAdded] = useState<string>();
  // Each country added starts the box afresh, empty and closed.
  const [boxes, setBoxes] = useState(0);
  // What's in the box, not picked: the box keeps it as it loses focus, for "Save" to read.
  const [typed, setTyped] = useState('');
  const [boxError, setBoxError] = useState<string>();
  // Where focus goes once the rows change: a row's answer by its country, or '' for the box.
  const [focus, setFocus] = useState<{ to: string; times: number }>();
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focus === undefined) return;
    if (focus.to === '') {
      box.current?.querySelector('input')?.focus();
      return;
    }
    // The answer a row has, or its first: where Tab would land in it.
    const row = list.current?.querySelector(`[data-country="${focus.to}"]`);
    (row?.querySelector<HTMLInputElement>('input:checked') ?? row?.querySelector('input'))?.focus();
  }, [focus]);

  const focusOn = (to: string) => {
    setFocus((before) => ({ to, times: (before?.times ?? 0) + 1 }));
  };

  const add = (code: string) => {
    if (!covered(rows).has(code)) {
      setRows((shown) => [...shown, { country: code, choice: null }]);
      setAdded(code);
    }
    setTyped('');
    setBoxes((times) => times + 1);
  };

  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const remove = (code: string) => {
    const at = rows.findIndex(({ country }) => country === code);
    const gone = rows[at];
    if (gone === undefined) return;
    setRows((shown) => shown.filter(({ country }) => country !== code));
    setMissing((before) => new Set([...before].filter((each) => each !== code)));
    focusOn(rows[at + 1]?.country ?? '');
    showToast({
      text: `${nameOf(code)} removed.`,
      // Back where it was, as it was answered; not once the rows have been saved without it, nor
      // where it has been added again.
      undo: (): Promise<false | undefined> => {
        if (!isHere.current) return Promise.resolve(false);
        setRows((shown) =>
          covered(shown).has(code) ? shown : [...shown.slice(0, at), gone, ...shown.slice(at)],
        );
        focusOn(code);
        return Promise.resolve(undefined);
      },
      back: 'It’s back.',
    });
  };

  const choose = (code: string, choice: 'yes' | 'later') => {
    setRows((shown) => shown.map((row) => (row.country === code ? { ...row, choice } : row)));
    setMissing((before) => new Set([...before].filter((each) => each !== code)));
  };

  useEffect(() => {
    if (still) return;
    const chooseByNumber = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.isComposing || elsewhere(event.target) || !/^[1-9]$/.test(event.key)) return;
      const nth = Number(event.key) - 1;
      const row = rows.slice(0, KEYED_ROWS)[Math.floor(nth / ANSWERS.length)];
      const answer = ANSWERS[nth % ANSWERS.length];
      if (row === undefined || answer === undefined) return;
      event.preventDefault();
      choose(row.country, answer.id);
      focusOn(row.country);
    };
    document.addEventListener('keydown', chooseByNumber);
    return () => {
      document.removeEventListener('keydown', chooseByNumber);
    };
  }, [rows, still]);

  const save = () => {
    let next = rows;
    const text = typed.trim();
    if (text !== '') {
      const code = countryCodeOf(text) ?? regionCodeOf(text);
      if (code === undefined) {
        setBoxError('Pick the country from the list.');
        focusOn('');
        return;
      }
      // One the list already answers for, by its row or its region's, is answered.
      if (!covered(rows).has(code)) {
        next = [...rows, { country: code, choice: null }];
      }
      add(code);
    }
    const open = next.filter(({ choice }) => choice === null).map(({ country }) => country);
    const [first] = open;
    if (first !== undefined) {
      setMissing(new Set(open));
      focusOn(first);
      return;
    }
    onSave(next.flatMap(({ country, choice }) => (choice === null ? [] : [{ country, choice }])));
  };

  return (
    <>
      {still ? (
        <p className={card['question']}>Where can you already work?</p>
      ) : (
        <h2 id="the-question" ref={question} tabIndex={-1} className={card['question']}>
          Where can you already work?
        </h2>
      )}
      <form
        className={styles['form']}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {rows.length > 0 && (
          <ul ref={list} className={styles['rows']} aria-label="Countries you can already work in">
            {rows.map(({ country, choice }, nth) => (
              <li
                key={country}
                data-country={country}
                className={`${styles['row'] ?? ''} ${added === country ? (moment['drop'] ?? '') : ''}`}
              >
                <div className={styles['head']}>
                  <span id={`${id}-${country}`} className={styles['country']}>
                    {nameOf(country)}
                  </span>
                  <AriaButton
                    className={styles['remove']}
                    aria-label={`Remove ${nameOf(country)}`}
                    onPress={() => {
                      remove(country);
                    }}
                  >
                    <svg viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
                      <path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />
                    </svg>
                  </AriaButton>
                </div>
                <RadioGroup
                  aria-labelledby={`${id}-${country}`}
                  orientation="horizontal"
                  value={choice}
                  isInvalid={missing.has(country)}
                  className={styles['answer']}
                  onChange={(picked) => {
                    choose(country, picked === 'later' ? 'later' : 'yes');
                  }}
                >
                  <div className={styles['answers']}>
                    {ANSWERS.map(({ id: answer, words }, index) => {
                      const key =
                        nth < KEYED_ROWS ? String(nth * ANSWERS.length + index + 1) : undefined;
                      return (
                        <RadioField
                          key={answer}
                          value={answer}
                          className={styles['field']}
                          // React Aria's radios don't pass this attribute on.
                          inputRef={(node) => {
                            if (key !== undefined) node?.setAttribute('aria-keyshortcuts', key);
                          }}
                        >
                          <RadioButton
                            className={`${pills['pill'] ?? ''} ${styles['choice'] ?? ''}`}
                            data-ticks
                          >
                            <span className={pills['face']}>
                              <span
                                className={pills['number']}
                                data-none={key === undefined || undefined}
                                aria-hidden="true"
                              >
                                {key}
                              </span>
                              <span className={pills['words']}>{words}</span>
                              {/* There while it's not chosen too, unseen, so a choice pops it in. */}
                              <svg
                                className={pills['check']}
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <path d="M5 12.5l4.5 4.5L19 7.5" />
                              </svg>
                            </span>
                          </RadioButton>
                        </RadioField>
                      );
                    })}
                  </div>
                  <FieldMessage error={`Choose one for ${countryName(country)}, or remove it.`} />
                </RadioGroup>
              </li>
            ))}
          </ul>
        )}
        <div
          ref={box}
          // Enter in the box adds the country written, or the one country its letters match,
          // where it would have saved a list with a row nobody had answered. An option picked out
          // with the arrow keys is the list's to take; an empty box still saves. Caught before the
          // box's own keys, so a country can't be added twice.
          onKeyDownCapture={(event) => {
            if (event.key !== 'Enter' || typed.trim() === '') return;
            const target = event.target instanceof Element ? event.target : undefined;
            if (target?.getAttribute('aria-activedescendant')) return;
            event.preventDefault();
            event.stopPropagation();
            const found = matching(rows, typed);
            const code =
              countryCodeOf(typed) ??
              regionCodeOf(typed) ??
              (found.length === 1 ? found[0]?.id : undefined);
            if (code === undefined) {
              if (found.length === 0) setBoxError('Pick the country from the list.');
              return;
            }
            const listedAlready = covered(rows).has(code);
            add(code);
            focusOn(listedAlready ? '' : code);
          }}
        >
          <ComboBox
            key={boxes}
            label="Add a country"
            // A country already listed isn't offered again, nor one in a region listed, and the list
            // says why when one is looked for.
            options={COUNTRIES.filter(({ id: code }) => !covered(rows).has(code))}
            empty={listedAlready(rows, typed)}
            placeholder="Type to find it"
            value={null}
            allowsCustomValue
            error={boxError}
            onInputChange={(text) => {
              setTyped(text);
              setBoxError(undefined);
            }}
            onChange={(picked) => {
              if (typeof picked !== 'string') return;
              add(picked);
              focusOn(picked);
            }}
          />
        </div>
        {unsaved}
        <CardFoot
          save={
            <Button variant="primary" type="submit">
              Save
            </Button>
          }
          onLater={onLater}
          laterWords={laterWords}
          keys={
            rows.length === 0
              ? undefined
              : `${keysFor(Math.min(rows.length, KEYED_ROWS) * ANSWERS.length)}, then Save`
          }
        />
      </form>
    </>
  );
}
