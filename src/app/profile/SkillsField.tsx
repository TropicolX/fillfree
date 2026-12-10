import { useState } from 'react';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { RemovableTags, type TagItem } from '../../ui/components/Tags';
import { linesOf, SKILL_LONGEST, SKILL_TOO_LONG, skillsIn } from './fix-profile';
import styles from './profile-panel.module.css';

/** An added skill's tag id: its name after a mark no skill's id starts with. */
const ADDED = '+';

/** What "Add a skill" holds at most: a few names, with commas between. */
const ADDING_LONGEST = 2000;

/**
 * The profile's skills in their editor, each with its "remove" button; where it `adds`, "Add a
 * skill" under them, with "Add" beside it (Enter adds it too), as a story's facts are added. A
 * skill it lists already isn't listed twice: it's there to see. Commas between names add each,
 * and one too long to be a skill is said so on the field, with none of them added.
 */
export function SkillsField({
  label,
  skills,
  kept,
  added,
  adding,
  error,
  onChange,
}: {
  label: string;
  /** The profile's skills. */
  skills: readonly TagItem[];
  /** The ids of those still listed, a line each. */
  kept: string;
  /** The names added here, a line each. */
  added: string;
  /** What's written in "Add a skill"; undefined where skills are only removed. */
  adding: string | undefined;
  /** What the editor's check found wrong with what's still written in "Add a skill". */
  error?: string | undefined;
  onChange: (change: { skills?: string; added?: string; adding?: string }) => void;
}) {
  // Once an "Add" is turned back, or the editor's "Done", the field says why while a name in it
  // is still too long to be a skill.
  const [turnedBack, setTurnedBack] = useState(false);
  const written = skillsIn(adding ?? '');
  const tooLong = written.some((each) => each.length > SKILL_LONGEST);
  const keptIds = linesOf(kept);
  const addedNames = linesOf(added);
  const items = [
    ...keptIds.flatMap((id) => skills.filter((skill) => skill.id === id)),
    ...addedNames.map((name) => ({ id: `${ADDED}${name}`, name })),
  ];
  const add = () => {
    setTurnedBack(tooLong);
    if (tooLong) return;
    const listed = new Set(items.map(({ name }) => name.toLowerCase()));
    const names = written.filter((each) => {
      const fresh = !listed.has(each.toLowerCase());
      listed.add(each.toLowerCase());
      return fresh;
    });
    onChange({ added: [...addedNames, ...names].join('\n'), adding: '' });
  };
  return (
    <div className={styles['wide']}>
      <RemovableTags
        label={label}
        items={items}
        onRemove={(ids) => {
          onChange({
            skills: keptIds.filter((id) => !ids.has(id)).join('\n'),
            added: addedNames.filter((name) => !ids.has(`${ADDED}${name}`)).join('\n'),
          });
        }}
      />
      <p className={styles['tagsHelp']}>Remove what isn&apos;t yours. fillfree keeps the rest.</p>
      {adding !== undefined && (
        <div className={styles['addTag']}>
          <Field
            label="Add a skill"
            value={adding}
            maxLength={ADDING_LONGEST}
            validationBehavior="aria"
            {...(tooLong && (turnedBack || error !== undefined) ? { error: SKILL_TOO_LONG } : {})}
            onChange={(value) => {
              onChange({ adding: value });
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Enter adds it, where in the editor it would keep the whole change.
              event.preventDefault();
              add();
            }}
            action={
              <Button variant="secondary" onPress={add}>
                Add
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}
