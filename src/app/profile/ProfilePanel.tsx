import {
  createContext,
  type Ref,
  type RefObject,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Failure, ShownAt } from '../../errors/Failure';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { FILLED_BY_AI } from '../../resume/ai-fill';
import type { Unsure } from '../../resume/parse';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { Saved } from '../../ui/components/Saved';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Address } from '../../ui/components/Whole';
import { ADDABLE_LISTS, missingOf } from './missing';
import { preview } from './preview';
import {
  aboutDoubt,
  applyFix,
  checkFix,
  fixFieldsFor,
  newEntryField,
  removalOf,
  valuesFor,
  type AddableList,
  type FixField,
} from './fix-profile';
import { PointsField } from './PointsField';
import { SkillsField } from './SkillsField';
import styles from './profile-panel.module.css';
import { DOT } from '../../lib/text';
import { joined, whenOf } from './lines';

/**
 * One part of an entry, such as its dates: why fillfree doubts it, the doubt's field, whether the
 * person fixed it on this visit, and whether that fix has just landed. A part that's prose, as the
 * summary's start is, runs on over lines as text does.
 */
interface Part {
  text: string;
  doubt?: string | undefined;
  field?: string;
  fixed?: boolean;
  /** Fixed by adding it: fillfree had found none. */
  added?: boolean;
  /** Saved from "Edit" or "Add", with no doubt on it: it had no highlight to clear. */
  plain?: boolean;
  landing?: boolean;
  prose?: boolean;
  /** An email or a page's address, its names joined by hyphens kept whole (`Address`). */
  address?: boolean;
}

/** Fixing a doubt in place: which one is open, and how to open, save and close one. */
interface Fixing {
  open: string | undefined;
  profile: Profile;
  /** Opens a field's editor; `added` when "Not found"'s "Add" opened it. */
  start: (field: string, how?: { added?: boolean }) => void;
  save: (field: string, values: Record<string, string>) => Promise<void>;
  cancel: () => void;
  /** Takes the entry a field names out of the profile, when it can be. */
  remove?: (target: Removing) => Promise<void>;
}

/** Told what's in an open editor's fields as they're typed in, and nothing once it closes. */
const Typing = createContext<
  ((field: string, values: Record<string, string> | undefined) => void) | undefined
>(undefined);

/** An entry to remove: a field that names it, its line's field, and what the line calls it. */
export interface Removing {
  field: string;
  line: string;
  name: string;
}

/**
 * A fix's fields in their groups: a line's dates together, "from" and "to" side by side, so a wrap
 * never parts them; every other field on its own.
 */
function together(fields: readonly FixField[]): FixField[][] {
  const groups: FixField[][] = [];
  for (const each of fields) {
    const last = groups.at(-1);
    if (each.kind === 'date' && last?.[0]?.kind === 'date') last.push(each);
    else groups.push([each]);
  }
  return groups;
}

/**
 * A doubt's fix, in place of its line: the fields it's fixed with, holding what fillfree read,
 * "done" (or Enter) to keep them, and "cancel" (or Escape) to leave them as they were. What the
 * fix's check finds wrong shows on its field, and focus goes to the first; a fix that can't be
 * saved says so, and keeps what the person wrote.
 */
function FixEditor({
  field,
  fields,
  start,
  skills = [],
  addsSkills = false,
  onDone,
  onCancel,
  removal,
}: {
  field: string;
  fields: readonly FixField[];
  start: Record<string, string>;
  /** The profile's skills, for a fix that removes some. */
  skills?: readonly { id: string; name: string }[];
  /** Whether skills are added here too, as on the whole profile. */
  addsSkills?: boolean;
  onDone: (values: Record<string, string>) => Promise<void>;
  onCancel: () => void;
  /** "Remove this role", for an editor whose entry can be taken out of the profile. */
  removal?: { label: string; onRemove: () => Promise<void> };
}) {
  const [values, setValues] = useState(start);
  const typing = useContext(Typing);
  useEffect(() => {
    typing?.(field, values);
  }, [typing, field, values]);
  useEffect(
    () => () => {
      typing?.(field, undefined);
    },
    [typing, field],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState<ErrorEntry>();
  // Setup or the Profiles page, for the report a failed save opens.
  const shown = useContext(ShownAt);
  const form = useRef<HTMLFormElement>(null);
  // Focus starts in the first field, and goes to the first one in error only after a "done" the
  // check turned back: ticking a box that clears an error leaves it where it is.
  const [turnedBack, setTurnedBack] = useState(0);
  useEffect(() => {
    // On the next frame: a tag list draws its tags a moment after the fix opens. A field that took
    // focus before then keeps it, so what's typed there doesn't go on in the first.
    const frame = requestAnimationFrame(() => {
      if (turnedBack === 0 && form.current?.contains(document.activeElement) === true) return;
      const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      const first = form.current?.querySelector<HTMLElement>('input, textarea, [role="row"]');
      (invalid ?? first)?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [turnedBack]);
  const still = values['current'] === 'true';
  // Escape anywhere in the fix leaves it, from a field, the checkbox or a tag alike.
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    const element = form.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel.current();
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, []);
  /** A field, drawn as its kind is: tags, points, a checkbox, or a text field. */
  const one = ({ name, label, max, maxItems, multiline, long, kind }: FixField) =>
    kind === 'tags' ? (
      <SkillsField
        key={name}
        label={label}
        skills={skills}
        kept={values[name] ?? ''}
        added={values['added'] ?? ''}
        adding={addsSkills ? (values['adding'] ?? '') : undefined}
        error={errors['adding']}
        onChange={(change) => {
          setValues((shown) => ({ ...shown, ...change }));
        }}
      />
    ) : kind === 'points' ? (
      <div key={name} className={styles['wide']}>
        <PointsField
          label={label}
          value={values[name] ?? ''}
          max={max}
          {...(maxItems === undefined ? {} : { maxItems })}
          onChange={(value) => {
            setValues((shown) => ({ ...shown, [name]: value }));
          }}
        />
      </div>
    ) : kind === 'still' ? (
      <div key={name} className={styles['still']}>
        <Checkbox
          isSelected={still}
          onChange={(on) => {
            setValues((shown) => ({ ...shown, [name]: on ? 'true' : '' }));
            // Still going, the end has nothing to be wrong about.
            if (on) setErrors(({ end: _end, ...rest }) => rest);
          }}
        >
          {label}
        </Checkbox>
      </div>
    ) : (
      <div
        key={name}
        className={
          multiline
            ? styles['wide']
            : long
              ? styles['long']
              : kind === 'date'
                ? styles['date']
                : styles['narrow']
        }
      >
        <Field
          label={label}
          value={values[name] ?? ''}
          maxLength={max}
          // The fix's own check says what's wrong on "done". The browser's check would hold
          // that error and turn back every "done" after it, though the field is put right.
          validationBehavior="aria"
          {...(multiline ? { multiline } : {})}
          {...(errors[name] === undefined ? {} : { error: errors[name] })}
          // While the role is still going, it has no end to write.
          isDisabled={name === 'end' && still}
          onChange={(value) => {
            setValues((shown) => ({ ...shown, [name]: value }));
          }}
        />
      </div>
    );
  return (
    <form
      ref={form}
      className={styles['editor']}
      data-editor={field}
      // A step into the list where "Add a role" was, and back out of it as it closes.
      data-depth={1}
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || removing) return;
        const found = checkFix(field, values);
        setErrors(found);
        if (Object.keys(found).length > 0) {
          setTurnedBack((times) => times + 1);
          return;
        }
        setSaving(true);
        setFailed(undefined);
        // The profile may have gone meanwhile, as a restore in another tab would do it.
        onDone(values).catch(() => {
          setSaving(false);
          setFailed(ERRORS.profileUnsaved);
        });
      }}
    >
      <div className={styles['fields']}>
        {together(fields).map((group) =>
          group.length > 1 ? (
            <div key={group.map(({ name }) => name).join(' ')} className={styles['dates']}>
              {group.map(one)}
            </div>
          ) : (
            group.map(one)
          ),
        )}
      </div>
      {failed && <Failure error={failed} className={styles['problem']} {...shown} />}
      <div className={styles['editorActions']}>
        <Button variant="secondary" type="submit" isPending={saving} working="Saving">
          Done
        </Button>
        <Button variant="link" onPress={onCancel}>
          Cancel
        </Button>
        {/* Apart from keeping and leaving: it takes the whole entry away, with "Undo" after. */}
        {removal !== undefined && (
          <span className={styles['removeEntry']}>
            <Button
              variant="link"
              isDisabled={saving}
              isPending={removing}
              working="Removing"
              onPress={() => {
                setRemoving(true);
                setFailed(undefined);
                // Taken out, these fields go with it.
                removal.onRemove().catch(() => {
                  setRemoving(false);
                  setFailed(ERRORS.lineUnremoved);
                });
              }}
            >
              {removal.label}
            </Button>
          </span>
        )}
      </div>
    </form>
  );
}

/**
 * One entry of a row: its parts, and the field its whole line is edited with ("contact",
 * "experience.experience-1"), what to call it ("contact details", "Designer, Kumo"), whether it was
 * changed on this visit, and whether it just was.
 */
interface Entry {
  key: string;
  parts: readonly Part[];
  field?: string;
  name?: string;
  fixed?: boolean;
  /** Fixed by adding it: the list had none. */
  added?: boolean;
  /** Changed with no doubt on it. */
  plain?: boolean;
  landing?: boolean;
}

/**
 * How many bullets a role, degree or project has, "1 bullet" or "5 bullets", or nothing for none: its
 * editor shows them.
 */
const pointsPart = (points: readonly string[]): Part[] =>
  points.length === 0
    ? []
    : [{ text: points.length === 1 ? '1 bullet' : `${String(points.length)} bullets` }];

/** An entry with a doubt, or one fixed on this visit: a row keeps it in view. */
const standsOut = (entry: Entry) =>
  entry.fixed === true ||
  entry.parts.some((part) => part.doubt !== undefined || part.fixed === true);

/** U+2060, the word joiner: no line breaks either side of it, and it takes no room. */
const JOINER = '\u2060';

/**
 * An entry's parts, a dot between them, each kept whole on a line, so a phone number never breaks;
 * prose runs on over lines, so its first line is the row's and "Edit" follows its last word.
 * What fillfree doubts is on the highlighter, with the reasons at the end of the line (SPEC 4.1:
 * only the fields it's unsure of get the highlighter, each with a short reason). A line with no
 * doubt ends with "Edit", which opens every field on it (every value can be
 * changed here).
 */
function EntryLine({ entry, fixing }: { entry: Entry; fixing?: Fixing | undefined }) {
  const { parts } = entry;
  const openPart = parts.find(({ field }) => field !== undefined && field === fixing?.open);
  const openField =
    openPart?.field ??
    (entry.field !== undefined && entry.field === fixing?.open ? entry.field : undefined);
  const fields = openField === undefined ? undefined : fixFieldsFor(openField);
  if (fixing && openField !== undefined && fields) {
    const field = openField;
    const removal = removalOf(field);
    const remove = fixing.remove;
    return (
      <FixEditor
        field={field}
        fields={fields}
        start={valuesFor(fixing.profile, field)}
        onDone={(values) => fixing.save(field, values)}
        onCancel={fixing.cancel}
        {...(removal === undefined || remove === undefined
          ? {}
          : {
              removal: {
                label: `Remove ${removal}`,
                onRemove: () =>
                  remove({ field, line: entry.field ?? field, name: entry.name ?? 'it' }),
              },
            })}
      />
    );
  }
  // Each reason once, though the AI may have filled a role's title and its dates; it carries the
  // fix of a part that has one, and the fields it's about.
  const reasons = new Map<string, string | undefined>();
  const about = new Map<string, string[]>();
  for (const { doubt, field } of parts) {
    if (doubt === undefined) continue;
    const kept = reasons.get(doubt);
    const fixable = (name: string | undefined) => name !== undefined && Boolean(fixFieldsFor(name));
    if (!reasons.has(doubt) || (!fixable(kept) && fixable(field))) reasons.set(doubt, field);
    about.set(doubt, [...(about.get(doubt) ?? []), ...(field === undefined ? [] : [field])]);
  }
  /** What a reason starts with, where the line has more than one and it doesn't say it itself. */
  const subject = (doubt: string) =>
    reasons.size > 1 ? aboutDoubt(doubt, about.get(doubt) ?? []) : undefined;
  const changed = [entry, ...parts].filter(({ fixed }) => fixed === true);
  const editShown =
    fixing !== undefined &&
    reasons.size === 0 &&
    entry.field !== undefined &&
    fixFieldsFor(entry.field) !== undefined;
  // What follows the line's last word: "fixed" and "Edit", kept on its line, never one alone.
  const tail = (changed.length > 0 || editShown) && (
    <span className={styles['holds']}>
      {JOINER}
      {changed.length > 0 && (
        <Changed landing={changed.some(({ landing }) => landing === true)} how={howOf(changed)} />
      )}
      {fixing && editShown && entry.field !== undefined && (
        <AriaButton
          className={`${styles['fix'] ?? ''} ${styles['edit'] ?? ''}`}
          data-edit={entry.field}
          // Each "Edit" says what it edits, for those who move from button to button.
          aria-label={`Edit ${entry.name ?? 'this'}`}
          onPress={() => {
            if (entry.field !== undefined) fixing.start(entry.field);
          }}
        >
          <span data-words>Edit</span>
        </AriaButton>
      )}
    </span>
  );
  const line = (
    <>
      {parts.map(({ text, doubt, fixed, plain, landing, prose, address }, index) => (
        <span key={index} className={prose ? styles['prose'] : styles['part']}>
          {/* The dot starts the part after it, in room the line's clip cuts away at a line's
              start, so a wrapped line neither starts nor ends with one. */}
          {index > 0 && <span className={styles['dot']}>·</span>}
          {/* What was edited or added with no doubt on it had no highlight, so it keeps no
              highlight's room, and none wipes. */}
          <span
            // What their AI filled in is in the colour of its words they've yet to read.
            data-added={doubt === FILLED_BY_AI ? '' : undefined}
            className={
              doubt !== undefined
                ? styles['mark']
                : fixed && plain !== true
                  ? `${styles['cleared'] ?? ''} ${landing ? (styles['clearing'] ?? '') : ''}`
                  : undefined
            }
          >
            {address === true ? <Address>{text}</Address> : text}
          </span>
          {index === parts.length - 1 && tail}
        </span>
      ))}
      {parts.length === 0 && tail}
    </>
  );
  return (
    <>
      {/* Prose runs on from the row's edge, so only a line of parts is drawn in its dots' room. */}
      {parts.some(({ prose }) => prose === true) ? (
        line
      ) : (
        <span className={styles['line']}>{line}</span>
      )}
      {reasons.size > 0 && (
        <span className={styles['reasons']}>
          {[...reasons].map(([doubt, field]) => (
            <span key={doubt} className={styles['reason']}>
              <span>
                {subject(doubt) !== undefined && (
                  <span className={styles['about']}>{subject(doubt)}: </span>
                )}
                {doubt}
              </span>
              {fixing && field !== undefined && fixFieldsFor(field) && (
                <AriaButton
                  className={styles['fix']}
                  data-fix={field}
                  onPress={() => {
                    fixing.start(field);
                  }}
                >
                  <span data-words>Fix</span>
                </AriaButton>
              )}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

/** How a line was changed: what fillfree hadn't found, what it wasn't sure of, or neither. */
type How = 'Added' | 'Fixed' | 'Saved';

/** How the parts of a line changed on this visit were, as one word. */
const howOf = (changed: readonly { added?: boolean; plain?: boolean }[]): How => {
  if (changed.some(({ added }) => added === true)) return 'Added';
  return changed.every(({ plain }) => plain === true) ? 'Saved' : 'Fixed';
};

/**
 * What the person changed on this visit: a check in the done colour, then how. As the change lands
 * the check pops in, and its word with it.
 */
function Changed({ landing, how }: { landing: boolean; how: How }) {
  return (
    <span className={styles['changed']}>
      {/* In by 300 ms, as the highlight wipes away. */}
      <Saved how={how} lands={landing} after={1} />
    </span>
  );
}

/**
 * What fillfree found none of (SPEC 4.1): one row, its names in a quiet line and one "Add", whose
 * menu opens each one's editor in place, empty. Once one's added, its own row shows it, so this
 * row names what's still missing. Quiet, so it doesn't outshout what fillfree doubts.
 */
function Missing({
  profile,
  fixing,
  removed,
}: {
  profile: Profile;
  fixing?: Fixing | undefined;
  /** An entry just removed: its list, with none left, is one to add to, not one being added to. */
  removed: string | undefined;
}) {
  if (fixing === undefined) return null;
  const missing = missingOf(profile);
  const open = fixing.open === removed ? undefined : fixing.open;
  const opened = missing.find(
    ({ field }) =>
      field === open ||
      (ADDABLE_LISTS.some(({ list }) => list === field) && open?.startsWith(`${field}.`)),
  );
  if (opened) {
    return (
      <div className={styles['row']}>
        <span className={styles['label']}>{opened.label}</span>
        <div className={styles['entries']} data-glide-rows>
          <FixEditor
            field={open ?? opened.field}
            fields={fixFieldsFor(open ?? opened.field) ?? []}
            start={valuesFor(profile, open ?? opened.field)}
            onDone={(values) => fixing.save(open ?? opened.field, values)}
            onCancel={fixing.cancel}
          />
        </div>
      </div>
    );
  }
  if (missing.length === 0) return null;
  const names = new Intl.ListFormat('en', { type: 'conjunction' }).format(
    missing.map(({ name }) => name),
  );
  return (
    <div className={styles['row']}>
      <span className={styles['label']}>Not found</span>
      <div className={styles['entries']} data-glide-rows>
        <span className={`${styles['entry'] ?? ''} ${styles['missing'] ?? ''}`}>
          <span>{`${names.charAt(0).toUpperCase()}${names.slice(1)}`}</span>
          <MenuTrigger>
            <AriaButton className={styles['fix']} data-adds aria-label="Add what wasn’t found">
              <span data-words>Add</span>
            </AriaButton>
            <Menu
              label="Add what wasn’t found"
              items={missing.map(({ field, name }) => ({ id: field, label: `Add ${name}` }))}
              onAction={(field) => {
                const list = ADDABLE_LISTS.find((each) => each.list === field)?.list;
                fixing.start(list === undefined ? field : newEntryField(list), { added: true });
              }}
            />
          </MenuTrigger>
        </span>
      </div>
    </div>
  );
}

/**
 * One row: its label and count, its first entry (the resume's lead, as the current role is) and
 * each after it that fillfree doubts, in the list's order, and the rest folded away under "N more",
 * or every entry, `whole`. Chips, as skills are, show the
 * first six; a doubt about them all is fixed by removing the ones that aren't the person's. A list
 * that `adds` ends with "Add a role" or the like, which opens an empty editor at its end.
 */
function Row({
  label,
  count,
  entries,
  chips,
  fixing,
  whole = false,
  adds,
}: {
  label: string;
  count?: number | undefined;
  entries: readonly Entry[];
  /** Short entries side by side, why fillfree doubts them all, if it does, and the doubt's field. */
  chips?: {
    doubt?: string | undefined;
    field: string;
    fixed?: boolean;
    added?: boolean;
    plain?: boolean;
    landing?: boolean;
  };
  fixing?: Fixing | undefined;
  /** Every entry in view, none folded away. */
  whole?: boolean;
  /** The list the row's entries are in, and what one is called ("a role"), to add one more. */
  adds?: { list: AddableList; name: string } | undefined;
}) {
  const [open, setOpen] = useState(false);
  // The field of the entry "Add a role" opened: made once, when it's pressed.
  const [adding, setAdding] = useState<string>();
  const folded = whole
    ? entries
    : chips
      ? entries.slice(0, 6)
      : entries.filter((entry, index) => index === 0 || standsOut(entry));
  const shown = open ? entries : folded;
  const more = entries.length - folded.length;
  if (chips && fixing?.open === chips.field) {
    const field = chips.field;
    return (
      <div className={styles['row']}>
        <span className={styles['label']}>{label}</span>
        <FixEditor
          field={field}
          fields={fixFieldsFor(field) ?? []}
          start={valuesFor(fixing.profile, field)}
          skills={fixing.profile.skills}
          addsSkills={whole}
          onDone={(values) => fixing.save(field, values)}
          onCancel={fixing.cancel}
        />
      </div>
    );
  }
  return (
    <div className={styles['row']}>
      <span className={styles['label']}>
        {count === undefined ? label : `${label}${DOT}${String(count)}`}
      </span>
      <div
        className={chips ? styles['chips'] : styles['entries']}
        // Chips wrap as one part; the entries of a list each move.
        data-glide-rows={chips ? undefined : ''}
      >
        {shown.map(({ key, parts, ...rest }) =>
          chips ? (
            <span
              key={key}
              className={styles['chip']}
              data-doubted={chips.doubt === FILLED_BY_AI ? 'added' : chips.doubt !== undefined}
            >
              {parts.map(({ text }) => text).join(' ')}
            </span>
          ) : (
            <span key={key} className={styles['entry']} data-entry>
              <EntryLine entry={{ key, parts, ...rest }} fixing={fixing} />
            </span>
          ),
        )}
        {/* "24 more" belongs to the list, so it follows the chips; what's said about them all,
            and "Edit", come after it, last on the row as on every other. */}
        {more > 0 && (
          <AriaButton
            className={styles['more']}
            aria-expanded={open}
            onPress={() => {
              setOpen(!open);
            }}
          >
            <span data-words>{open ? 'Show fewer' : `${String(more)} more`}</span>
          </AriaButton>
        )}
        {chips?.doubt !== undefined && (
          <span className={styles['reasons']}>
            <span className={styles['reason']}>
              <span>{chips.doubt}</span>
              {fixing && (
                <AriaButton
                  className={styles['fix']}
                  data-fix={chips.field}
                  onPress={() => {
                    fixing.start(chips.field);
                  }}
                >
                  <span data-words>Fix</span>
                </AriaButton>
              )}
            </span>
          </span>
        )}
        {chips?.fixed === true && <Changed landing={chips.landing === true} how={howOf([chips])} />}
        {chips !== undefined && chips.doubt === undefined && fixing && (
          <AriaButton
            className={`${styles['fix'] ?? ''} ${styles['edit'] ?? ''}`}
            data-edit={chips.field}
            aria-label={`Edit ${label.toLowerCase()}`}
            onPress={() => {
              fixing.start(chips.field);
            }}
          >
            <span data-words>Edit</span>
          </AriaButton>
        )}
        {adds !== undefined &&
          fixing &&
          (adding !== undefined && fixing.open === adding ? (
            <FixEditor
              field={adding}
              fields={fixFieldsFor(adding) ?? []}
              start={valuesFor(fixing.profile, adding)}
              onDone={(values) => fixing.save(adding, values)}
              onCancel={fixing.cancel}
            />
          ) : (
            <AriaButton
              className={`${styles['fix'] ?? ''} ${styles['addOne'] ?? ''}`}
              data-add={adds.list}
              onPress={() => {
                const field = newEntryField(adds.list);
                setAdding(field);
                fixing.start(field);
              }}
            >
              <span data-words>{`Add ${adds.name}`}</span>
            </AriaButton>
          ))}
      </div>
    </div>
  );
}

/**
 * Each doubt that names something in this profile and has a "Fix", so the title counts only what's
 * on screen. A value cut at import is named by its place in its list ("projects.0.summary"), which
 * no line on screen is.
 */
export function doubtsIn(profile: Profile, unsure: readonly Unsure[]): Unsure[] {
  const ids = new Set([...profile.experience, ...profile.education].map(({ id }) => id));
  return unsure.filter(({ field }) => {
    if (fixFieldsFor(field) === undefined) return false;
    const [list, id] = field.split('.');
    return list === 'experience' || list === 'education' ? ids.has(id ?? '') : true;
  });
}

/** What the page asks of the panel: opening the first line left to check. */
export interface PanelHandle {
  fixFirst: () => void;
}

/**
 * A profile as setup's "check your profile" shows it (SPEC 4.1), built to the onboarding
 * reference: what fillfree read from the resume, grouped, with counts. Only what it doubts is on
 * the highlighter, each with its reason; the rest is folded away. Each line is changed in place.
 */
export function ProfilePanel({
  profile,
  unsure,
  onFix,
  onRemove,
  onwards,
  framed = true,
  whole = false,
  onlyDoubts = false,
  onTyping,
  handle,
}: {
  profile: Profile;
  unsure: readonly Unsure[];
  /** In a card of its own, as on setup's canvas; on a page that's a panel itself, without one. */
  framed?: boolean;
  /**
   * The whole profile, as the Profiles page shows it: every entry in view, and each list that has
   * entries ending with a way to add one more.
   */
  whole?: boolean;
  /** Only what fillfree doubts, and what was fixed on this visit, as their own paper has the rest. */
  onlyDoubts?: boolean;
  /**
   * The profile as it would be with what's being typed, at each change; nothing once what's typed
   * is kept or left. Kept the same between renders.
   */
  onTyping?: (profile: Profile | undefined) => void;
  /** Keeps the person's fix of a doubt; the profile and the doubts then come in fixed. */
  onFix?: (field: string, values: Record<string, string>) => Promise<void>;
  /** Takes an entry out of the profile; the profile then comes in without it. */
  onRemove?: (target: Removing) => Promise<void>;
  /** Where focus goes when an editor closes and nothing in the panel takes it. */
  onwards?: RefObject<HTMLElement | null>;
  /** For the Profiles head's "Check the first one". */
  handle?: Ref<PanelHandle>;
}) {
  const doubt = (field: string) => unsure.find((entry) => entry.field === field)?.reason;
  /** A part's doubt and the field it's about, for its mark and its fix. */
  // What the person fixed on this visit stays in view, marked "fixed", as the reference draws it.
  const [fixedHere, setFixedHere] = useState<ReadonlySet<string>>(() => new Set());
  // The fix that just landed plays the small moment, once: opening the next fix ends it, so a line
  // drawn again when that fix closes shows it still.
  const [landed, setLanded] = useState<string>();
  // What the person added here, which fillfree hadn't found: it says "added", not "fixed".
  const [addedHere, setAddedHere] = useState<ReadonlySet<string>>(() => new Set());
  // What was saved here with no doubt on it, from "Edit" or "Add": it had no highlight.
  const [plainHere, setPlainHere] = useState<ReadonlySet<string>>(() => new Set());
  const about = (field: string) => {
    const fixed = fixedHere.has(field) && doubt(field) === undefined;
    return {
      doubt: doubt(field),
      field,
      fixed,
      added: addedHere.has(field),
      plain: plainHere.has(field),
      landing: fixed && landed === field,
    };
  };
  /** A whole line edited with `field`, called `name`: whether it was changed on this visit, and just now. */
  const line = (field: string, name: string) => ({
    field,
    name,
    fixed: fixedHere.has(field),
    added: addedHere.has(field),
    plain: plainHere.has(field),
    landing: fixedHere.has(field) && landed === field,
  });
  const { contact, experience, education, skills } = profile;
  const { city, region, country } = contact.location;
  const contactParts = [
    { text: contact.fullName, ...about('contact.fullName') },
    { text: contact.email, address: true, ...about('contact.email') },
    { text: contact.phone, ...about('contact.phone') },
    { text: joined([city, region, country], ', '), ...about('contact.location') },
  ].filter(({ text }) => text !== '');
  const when = (dates: string, field: string): Part[] =>
    dates === '' && doubt(field) === undefined
      ? []
      : [{ text: dates === '' ? 'No dates' : dates, ...about(field) }];
  const roles = experience.map(({ id, title, company, start, end, current, highlights }) => ({
    key: id,
    ...line(`experience.${id}`, joined([title, company], ', ') || 'this role'),
    parts: [
      { text: joined([title, company], ', '), ...about(`experience.${id}.title`) },
      ...when(whenOf(start, end, current), `experience.${id}.dates`),
      ...pointsPart(highlights),
    ],
  }));
  const degrees = education.map(({ id, degree, field, institution, start, end, highlights }) => ({
    key: id,
    ...line(
      `education.${id}`,
      joined([joined([degree, field], ' '), institution], ', ') || 'this degree',
    ),
    parts: [
      {
        text: joined([joined([degree, field], ' '), institution], ', '),
        ...about(`education.${id}.degree`),
      },
      ...when(whenOf(start, end), `education.${id}.dates`),
      ...pointsPart(highlights),
    ],
  }));

  // Fixing in place: one doubt open at a time. Once it's kept, focus goes on to the next "fix",
  // or past the panel when none is left; closed unkept, back to the "fix" that opened it. A line
  // opened with "Edit" gives focus back to its "Edit" either way.
  const [open, setOpen] = useState<string>();
  // The last entry removed: its fields are still the open ones as the profile comes in without it.
  const [removed, setRemoved] = useState<string>();
  const panel = useRef<HTMLElement>(null);
  /** Where focus goes once the editor closes: `added` it came from "Not found", `kept` it saved. */
  interface After {
    fix?: string | undefined;
    edit?: string | undefined;
    added?: boolean;
    kept?: boolean;
  }
  const focusAfter = useRef<After>(undefined);
  // Whether the editor open now came from "Not found"'s "Add".
  const fromMissing = useRef(false);
  const [closed, setClosed] = useState(0);
  // Before the lines set off for their places (`glideRows`), so what takes focus is brought into
  // view where it will be, not where it's still drawn.
  useLayoutEffect(() => {
    const after = focusAfter.current;
    if (after === undefined) return;
    focusAfter.current = undefined;
    // After an edit or an add: its "Edit"; else, for an add left unkept, "Not found"'s "Add" that
    // opened it; else its line's "Edit" (a kept phone's is the contact line's); else its list's
    // "Add a role" that opened it; else, while something is still missing, that "Add", in order.
    const find = (selector: string) => panel.current?.querySelector<HTMLElement>(selector);
    const first = after.edit?.split('.')[0] ?? '';
    const target =
      after.edit === undefined
        ? find(after.fix === undefined ? '[data-fix]' : `[data-fix="${CSS.escape(after.fix)}"]`)
        : (find(`[data-edit="${CSS.escape(after.edit)}"]`) ??
          (after.added === true && after.kept !== true ? find('[data-adds]') : null) ??
          find(`[data-edit="${CSS.escape(first)}"]`) ??
          find(`[data-add="${CSS.escape(first)}"]`) ??
          find('[data-adds]'));
    // Nothing to fix and nowhere on: "Not found", which names a list whose last entry just went.
    (target ?? onwards?.current ?? find('[data-adds]'))?.focus();
    // An entry removed is gone from the profile a render before its fields are closed, and what
    // takes its place is on its way from then on.
  }, [closed, onwards, profile]);
  const close = (after: After = {}) => {
    focusAfter.current = { ...after, added: fromMissing.current };
    fromMissing.current = false;
    setOpen(undefined);
    setClosed((times) => times + 1);
  };
  /** Whether focus has yet to go where the last change left it to. */
  const waiting = () => focusAfter.current !== undefined;
  /** Whether a field is opened with "Edit": a line, or a doubt's field that has no doubt now. */
  const edited = (field: string) => doubt(field) === undefined;
  const fixing: Fixing | undefined =
    onFix === undefined
      ? undefined
      : {
          open,
          profile,
          start: (field, how) => {
            fromMissing.current = how?.added === true;
            setLanded(undefined);
            setOpen(field);
          },
          save: async (field, values) => {
            const editing = edited(field);
            // An edit that changes nothing just closes; nothing was fixed. It's the profile it
            // would keep that's compared, so a space at the end or "April 2019" for "Apr 2019"
            // is no change.
            const same =
              JSON.stringify(applyFix(profile, field, values)) === JSON.stringify(profile);
            if (editing && same) {
              close({ edit: field });
              return;
            }
            const empty = Object.values(valuesFor(profile, field)).every((value) => value === '');
            await onFix(field, values);
            // Skills added mark the skills row, whose chips have no line of their own.
            const marked = field === 'skills.new' ? 'skills' : field;
            if (empty) setAddedHere((shown) => new Set([...shown, marked]));
            // Plain only from its first save: a fixed doubt edited again keeps its highlight's
            // room, so it doesn't jump back.
            if (editing && !fixedHere.has(marked))
              setPlainHere((shown) => new Set([...shown, marked]));
            setFixedHere((shown) => new Set([...shown, marked]));
            setLanded(marked);
            close(editing ? { edit: field, kept: true } : {});
          },
          cancel: () => {
            if (open !== undefined && edited(open)) close({ edit: open });
            else close({ fix: open });
          },
          ...(onRemove === undefined
            ? {}
            : {
                remove: async (target: Removing) => {
                  // Focus goes on to the line after it in its row, or the one before it, or else
                  // where it goes after a fix.
                  const line = panel.current
                    ?.querySelector(`[data-editor="${CSS.escape(target.field)}"]`)
                    ?.closest('[data-entry]');
                  const beside = [line?.nextElementSibling, line?.previousElementSibling]
                    .map((each) => each?.querySelector<HTMLElement>('[data-edit], [data-fix]'))
                    .find((each) => each != null);
                  const { edit, fix } = beside?.dataset ?? {};
                  const after = edit !== undefined ? { edit } : fix !== undefined ? { fix } : {};
                  focusAfter.current = after;
                  setRemoved(target.field);
                  try {
                    await onRemove(target);
                  } catch (error) {
                    logger.error('Profile: a line couldn’t be removed', error);
                    // Still there, its fields open and the keyboard where it was.
                    focusAfter.current = undefined;
                    setRemoved(undefined);
                    throw error;
                  }
                  // Focus has moved with the entry, unless it was gone already.
                  if (waiting()) close(after);
                  else setOpen(undefined);
                },
              }),
        };
  useImperativeHandle(handle, () => ({
    fixFirst: () => {
      if (fixing === undefined) return;
      // A doubt already open is the one being checked, and has no "Fix" of its own while it's
      // open: the focus goes back into its fields.
      if (open !== undefined && unsure.some(({ field }) => field === open)) {
        panel.current
          ?.querySelector(`[data-editor="${CSS.escape(open)}"]`)
          ?.querySelector<HTMLElement>('input, textarea, [role="row"]')
          ?.focus();
        return;
      }
      // Else the first doubt shown, opened as its "Fix" opens it, its fields taking the focus.
      const fix = panel.current?.querySelector<HTMLElement>('[data-fix]')?.dataset['fix'];
      if (fix !== undefined) fixing.start(fix);
    },
  }));
  const plain = (list: readonly { id: string; name: string }[]) =>
    list.map(({ id, name }) => ({ key: id, parts: [{ text: name }] }));
  /** A line of one value, edited whole by its list and id ("links.link-0") and named for it. */
  const single = (list: string, id: string, text: string) => ({
    key: id,
    ...line(`${list}.${id}`, text),
    parts: [{ text, address: list === 'links' }],
  });
  const atTyping = useRef({ profile, onTyping });
  useEffect(() => {
    atTyping.current = { profile, onTyping };
  });
  const [typing] = useState(() => (field: string, values: Record<string, string> | undefined) => {
    const { profile: kept, onTyping: tell } = atTyping.current;
    tell?.(values === undefined ? undefined : applyFix(kept, field, values));
  });
  /** A row's entries: every one, or with `onlyDoubts` the ones with something to check. */
  const shownOf = <T extends Entry>(entries: readonly T[]): readonly T[] =>
    onlyDoubts ? entries.filter(standsOut) : entries;
  const skillsStand = about('skills').doubt !== undefined || about('skills').fixed;
  /** A list's "Add a role" and the like, on the whole profile. */
  const addsTo = (list: AddableList) =>
    whole ? ADDABLE_LISTS.find((each) => each.list === list) : undefined;
  const others = [
    [
      'Projects',
      'projects',
      profile.projects.map(({ id, name, highlights }) => ({
        ...single('projects', id, name),
        parts: [{ text: name }, ...pointsPart(highlights)],
      })),
    ],
    [
      'Certifications',
      'certifications',
      profile.certifications.map(({ id, name }) => single('certifications', id, name)),
    ],
    [
      'Languages',
      'languages',
      profile.languages.map(({ id, name }) => single('languages', id, name)),
    ],
    ['Links', 'links', profile.links.map(({ id, url }) => single('links', id, url))],
  ] as const;

  // One line each, where there's anything on it. A summary's start only: the whole of it is the
  // editor's to show.
  const alone: readonly { label: string; entry: Entry }[] = [
    ...(contactParts.length === 0
      ? []
      : [
          {
            label: 'Contact',
            entry: { key: 'contact', ...line('contact', 'contact details'), parts: contactParts },
          },
        ]),
    ...(profile.headline === ''
      ? []
      : [
          {
            label: 'Headline',
            entry: {
              key: 'headline',
              ...line('headline', 'headline'),
              parts: [{ text: profile.headline, ...about('headline') }],
            },
          },
        ]),
    ...(profile.summary === ''
      ? []
      : [
          {
            label: 'Summary',
            entry: {
              key: 'summary',
              ...line('summary', 'summary'),
              parts: [{ text: preview(profile.summary), prose: true, ...about('summary') }],
            },
          },
        ]),
  ];

  return (
    <section
      ref={panel}
      aria-label="What fillfree read"
      className={`${styles['panel'] ?? ''} ${moment['up'] ?? ''}`}
      data-framed={framed}
      data-glide-rows
      // With an edge of its own, it opens to its new foot with what opens in it.
      data-edged={framed ? '' : undefined}
      {...at(1)}
    >
      <Typing.Provider value={typing}>
        {alone.map(
          ({ label, entry }) =>
            shownOf([entry]).length > 0 && (
              <Row key={label} label={label} entries={[entry]} fixing={fixing} />
            ),
        )}
        {shownOf(roles).length > 0 && (
          <Row
            label="Experience"
            count={onlyDoubts ? undefined : roles.length}
            entries={shownOf(roles)}
            fixing={fixing}
            whole={whole || onlyDoubts}
            adds={addsTo('experience')}
          />
        )}
        {shownOf(degrees).length > 0 && (
          <Row
            label="Education"
            count={onlyDoubts ? undefined : degrees.length}
            entries={shownOf(degrees)}
            fixing={fixing}
            whole={whole || onlyDoubts}
            adds={addsTo('education')}
          />
        )}
        {skills.length > 0 && (!onlyDoubts || skillsStand) && (
          <Row
            label="Skills"
            count={skills.length}
            entries={plain(skills)}
            chips={{ ...about('skills') }}
            fixing={fixing}
            whole={whole}
          />
        )}
        {others.map(
          ([label, list, entries]) =>
            shownOf<Entry>(entries).length > 0 && (
              <Row
                key={label}
                label={label}
                count={onlyDoubts ? undefined : entries.length}
                entries={shownOf<Entry>(entries)}
                fixing={fixing}
                whole={whole || onlyDoubts}
                adds={addsTo(list)}
              />
            ),
        )}
        {!onlyDoubts && <Missing profile={profile} fixing={fixing} removed={removed} />}
      </Typing.Provider>
    </section>
  );
}
