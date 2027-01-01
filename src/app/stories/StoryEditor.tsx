import { useEffect, useId, useRef, useState } from 'react';
import type { BankEntry } from '../../bank/entry';
import { LABEL_LONGEST } from '../../bank/label';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import fields from '../../ui/components/field.module.css';
import type { StoryChanges } from './changes';
import {
  edited,
  FACT_LONGEST,
  FACTS_MOST,
  sameFact,
  WORDS_LONGEST,
  type StoryEdit,
} from './edited';
import { nameOf } from './story-rows';
import styles from './stories.module.css';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';

/*
 * A story changed on the Stories page (SPEC 4.14's "edit"): its name, their words, and
 * its facts, each taken out with its own button, or added in a field of their own. Nothing is
 * saved before "Save", and "Cancel" or Escape leaves it as it was. "Delete story", apart at the
 * end of the buttons, takes it away, with "Undo" after (`StoriesPage`). Where it happened isn't
 * changed here, as that needs the kind of place as well as its name.
 */

/** A fact as the editor lists it: one the story keeps, or one added since it opened. */
type Listed = { kept: string; text: string } | { added: number; text: string };

export function StoryEditor({
  story,
  changes,
  onDone,
  onDelete,
  from = 'name',
}: {
  story: BankEntry;
  changes: StoryChanges;
  /** Leaves the editor: with the story as it was saved, where it was. */
  onDone: (saved?: Pick<BankEntry, 'label' | 'words' | 'facts'>) => void;
  /** Deletes the story, failing where it couldn't. */
  onDelete: () => Promise<void>;
  /** Where focus starts: in its name, or at the end of their words, to add to them. */
  from?: 'name' | 'words';
}) {
  const factsHeading = useId();
  const [start] = useState(() => ({ name: nameOf(story), words: story.words }));
  const [name, setName] = useState(start.name);
  const [words, setWords] = useState(start.words);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [added, setAdded] = useState<readonly string[]>([]);
  const [adding, setAdding] = useState('');
  const [unnamed, setUnnamed] = useState(false);
  const [saving, setSaving] = useState(false);
  // What went wrong with the last save or delete, as it's said.
  const [problem, setProblem] = useState<ErrorEntry>();
  const form = useRef<HTMLFormElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const addBox = useRef<HTMLDivElement>(null);
  // Where focus goes once a fact is taken out: the next one's button, else the one before, else
  // the field that adds one.
  const focusAt = useRef<number>(undefined);

  const listed: Listed[] = [
    ...story.facts
      .filter(({ id, confirmed }) => confirmed && !removed.includes(id))
      .map(({ id, text }) => ({ kept: id, text })),
    ...added.map((text, at) => ({ added: at, text })),
  ];
  const full =
    story.facts.filter(({ id }) => !removed.includes(id)).length + added.length >= FACTS_MOST;

  useEffect(() => {
    const [name, told] = form.current?.querySelectorAll('textarea') ?? [];
    if (from === 'name') {
      name?.focus();
      return;
    }
    told?.focus();
    told?.setSelectionRange(told.value.length, told.value.length);
  }, [from]);
  useEffect(() => {
    const at = focusAt.current;
    if (at === undefined) return;
    focusAt.current = undefined;
    const buttons = [...(list.current?.querySelectorAll('button') ?? [])];
    (
      buttons[Math.min(at, buttons.length - 1)] ?? addBox.current?.querySelector('textarea')
    )?.focus();
  });
  // Escape anywhere in it leaves it, from a field or a fact's button alike.
  useEffect(() => {
    const element = form.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onDone();
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, [onDone]);

  const add = () => {
    const one = adding.trim();
    if (one === '' || full) return;
    // One it says already isn't listed twice: it's there to see.
    if (!listed.some(({ text }) => sameFact(text, one))) setAdded((shown) => [...shown, one]);
    setAdding('');
  };
  const remove = (fact: Listed, at: number) => {
    focusAt.current = at;
    if ('kept' in fact) setRemoved((gone) => [...gone, fact.kept]);
    else setAdded((shown) => shown.filter((_, each) => each !== fact.added));
  };

  return (
    <form
      ref={form}
      className={styles['editor']}
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        if (name.trim() === '') {
          setUnnamed(true);
          form.current?.querySelector('textarea')?.focus();
          return;
        }
        // A fact typed and not yet added is kept too: what they wrote before "Save" is saved.
        const typed = adding.trim();
        const rest: StoryEdit = {
          ...(words.trim() === start.words.trim() ? {} : { words }),
          removed,
          added: typed === '' ? added : [...added, typed],
        };
        // The name in the field is the one it keeps: given wherever the story saved would show
        // another, as one with no name of its own would once the fact it's named by goes.
        const edit: StoryEdit =
          name.trim() === nameOf(edited(story, rest)).trim() ? rest : { ...rest, name };
        const same =
          edit.name === undefined &&
          edit.words === undefined &&
          edit.removed.length === 0 &&
          edit.added.length === 0;
        if (same) {
          onDone();
          return;
        }
        setSaving(true);
        setProblem(undefined);
        changes.edit(story.id, edit).then(
          () => {
            onDone(edited(story, edit));
          },
          () => {
            setSaving(false);
            setProblem(ERRORS.storySaved);
          },
        );
      }}
    >
      <Field
        label="Name"
        grows
        value={name}
        maxLength={LABEL_LONGEST}
        validationBehavior="aria"
        {...(unnamed && name.trim() === '' ? { error: 'Give it a name.' } : {})}
        onChange={setName}
      />
      <Field
        label="In your words"
        value={words}
        maxLength={WORDS_LONGEST}
        multiline
        onChange={setWords}
      />
      <div className={styles['editFacts']} role="group" aria-labelledby={factsHeading}>
        <p id={factsHeading} className={fields['label']}>
          Facts
        </p>
        <p className={fields['help']}>An answer from this story says only these.</p>
        {listed.length > 0 && (
          <ul ref={list} className={styles['factList']}>
            {listed.map((fact, at) => (
              <li
                className={styles['fact']}
                key={'kept' in fact ? `kept ${fact.kept}` : `added ${String(fact.added)}`}
              >
                <span>{fact.text}</span>
                <Button
                  variant="link"
                  aria-label={`Remove “${fact.text}”`}
                  onPress={() => {
                    remove(fact, at);
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div ref={addBox} className={styles['addFact']}>
          <Field
            label="Add a fact"
            grows
            value={adding}
            maxLength={FACT_LONGEST}
            isDisabled={full}
            onChange={setAdding}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Enter adds it, where in a form it would save the whole story.
              event.preventDefault();
              add();
            }}
            action={
              <Button variant="secondary" onPress={add} isDisabled={full}>
                Add
              </Button>
            }
          />
        </div>
        {full && (
          <p className={fields['help']}>
            A story keeps up to {FACTS_MOST} facts. Remove one to add another.
          </p>
        )}
      </div>
      {problem !== undefined && (
        <Failure error={problem} step="stories" className={styles['failed']} />
      )}
      <div className={styles['editActions']}>
        <Button variant="primary" type="submit" isPending={saving} working="Saving">
          Save
        </Button>
        <Button
          variant="link"
          onPress={() => {
            onDone();
          }}
        >
          Cancel
        </Button>
        {/* Apart from saving and leaving: it takes the whole story away, with "Undo" after. */}
        <span className={styles['deleteStory']}>
          <Button
            variant="link"
            isDisabled={saving}
            onPress={() => {
              setSaving(true);
              setProblem(undefined);
              onDelete().catch(() => {
                setSaving(false);
                setProblem(ERRORS.storyDeleted);
              });
            }}
          >
            Delete story
          </Button>
        </span>
      </div>
    </form>
  );
}
