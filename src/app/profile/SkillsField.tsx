import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { RemovableTags, type TagItem } from '../../ui/components/Tags';
import { linesOf, SKILL_LONGEST } from './fix-profile';
import styles from './profile-panel.module.css';

/** An added skill's tag id: its name after a mark no skill's id starts with. */
const ADDED = '+';

/**
 * The profile's skills in their editor, each with its "remove" button; where it `adds`, "Add a
 * skill" under them, with "Add" beside it (Enter adds it too), as a story's facts are added. A
 * skill it lists already isn't listed twice: it's there to see. Commas between names add each.
 */
export function SkillsField({
  label,
  skills,
  kept,
  added,
  adding,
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
  onChange: (change: { skills?: string; added?: string; adding?: string }) => void;
}) {
  const keptIds = linesOf(kept);
  const addedNames = linesOf(added);
  const items = [
    ...keptIds.flatMap((id) => skills.filter((skill) => skill.id === id)),
    ...addedNames.map((name) => ({ id: `${ADDED}${name}`, name })),
  ];
  const add = () => {
    const listed = new Set(items.map(({ name }) => name.toLowerCase()));
    const names = (adding ?? '')
      .split(',')
      .map((each) => each.trim())
      .filter((each) => {
        const fresh = each !== '' && !listed.has(each.toLowerCase());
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
            maxLength={SKILL_LONGEST}
            onChange={(value) => {
              onChange({ adding: value });
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Enter adds it, where in the editor it would keep the whole change.
              event.preventDefault();
              add();
            }}
          />
          <Button variant="secondary" onPress={add}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}
