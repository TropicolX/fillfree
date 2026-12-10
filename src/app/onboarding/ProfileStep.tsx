import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button as AriaButton } from 'react-aria-components';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { at } from '../../ui/components/moment';
import { RemovableTags } from '../../ui/components/Tags';
import { showToast, Toasts } from '../../ui/components/Toast';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import { preview } from './preview';
import {
  applyFix,
  checkFix,
  dateOf,
  fixFieldsFor,
  newEntryField,
  removalOf,
  valuesFor,
  type FixField,
  type Removed,
} from './fix-profile';
import { PointsField } from './PointsField';
import styles from './profile-step.module.css';
import { StepPage } from './StepPage';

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

/** An entry to remove: a field that names it, its line's field, and what the line calls it. */
interface Removing {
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
  onDone,
  onCancel,
  removal,
}: {
  field: string;
  fields: readonly FixField[];
  start: Record<string, string>;
  /** The profile's skills, for a fix that removes some. */
  skills?: readonly { id: string; name: string }[];
  onDone: (values: Record<string, string>) => Promise<void>;
  onCancel: () => void;
  /** "Remove this role", for an editor whose entry can be taken out of the profile. */
  removal?: { label: string; onRemove: () => void };
}) {
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // Focus starts in the first field, and goes to the first one in error only after a "done" the
  // check turned back: ticking a box that clears an error leaves it where it is.
  const [turnedBack, setTurnedBack] = useState(0);
  useEffect(() => {
    // On the next frame: a tag list draws its tags a moment after the fix opens.
    const frame = requestAnimationFrame(() => {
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
      <div key={name} className={styles['wide']}>
        <RemovableTags
          label={label}
          items={(values[name] ?? '')
            .split('\n')
            .flatMap((id) => skills.filter((skill) => skill.id === id))}
          onRemove={(ids) => {
            setValues((shown) => ({
              ...shown,
              [name]: (shown[name] ?? '')
                .split('\n')
                .filter((id) => id !== '' && !ids.has(id))
                .join('\n'),
            }));
          }}
        />
        <p className={styles['tagsHelp']}>Remove what isn&apos;t yours. fillfree keeps the rest.</p>
      </div>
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
      onSubmit={(event) => {
        event.preventDefault();
        const found = checkFix(field, values);
        setErrors(found);
        if (Object.keys(found).length > 0) {
          setTurnedBack((times) => times + 1);
          return;
        }
        setSaving(true);
        setFailed(false);
        // The profile may have gone meanwhile, as a restore in another tab would do it.
        onDone(values).catch(() => {
          setSaving(false);
          setFailed(true);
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
      {failed && (
        <Failure error={ERRORS.profileUnsaved} className={styles['problem']} step="onboarding" />
      )}
      <div className={styles['editorActions']}>
        <Button variant="secondary" type="submit" isDisabled={saving}>
          Done
        </Button>
        <Button variant="link" onPress={onCancel}>
          Cancel
        </Button>
        {/* Apart from keeping and leaving: it takes the whole entry away, with "Undo" after. */}
        {removal !== undefined && (
          <span className={styles['removeEntry']}>
            <Button variant="link" onPress={removal.onRemove} isDisabled={saving}>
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
  landing?: boolean;
}

/** When a role or degree ran: "2019 to 2021", "2021 to now", or nothing when no date was read. */
function whenOf(start: string | null, end: string | null, current = false): string {
  const to = current ? 'now' : end === null ? '' : dateOf(end);
  if (start === null) return to;
  return to === '' ? dateOf(start) : `${dateOf(start)} to ${to}`;
}

/**
 * How many bullets a role, degree or project has, "1 bullet" or "5 bullets", or nothing for none: its
 * editor shows them.
 */
const pointsPart = (points: readonly string[]): Part[] =>
  points.length === 0
    ? []
    : [{ text: points.length === 1 ? '1 bullet' : `${String(points.length)} bullets` }];

/** The words that hold something, joined: "Product Designer, Tessel". */
const joined = (words: readonly string[], by: string) =>
  words.filter((word) => word !== '').join(by);

/** An entry with a doubt, or one fixed on this visit: a row keeps it in view. */
const standsOut = (entry: Entry) =>
  entry.fixed === true ||
  entry.parts.some((part) => part.doubt !== undefined || part.fixed === true);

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
                onRemove: () => {
                  void remove({ field, line: entry.field ?? field, name: entry.name ?? 'it' });
                },
              },
            })}
      />
    );
  }
  // Each reason once, though the AI may have filled a role's title and its dates; it carries the
  // fix of a part that has one, and the words it's about.
  const reasons = new Map<string, string | undefined>();
  const about = new Map<string, string>();
  for (const { doubt, field, text } of parts) {
    if (doubt === undefined) continue;
    const kept = reasons.get(doubt);
    const fixable = (name: string | undefined) => name !== undefined && Boolean(fixFieldsFor(name));
    if (!reasons.has(doubt) || (!fixable(kept) && fixable(field))) reasons.set(doubt, field);
    about.set(doubt, about.has(doubt) ? `${about.get(doubt) ?? ''}, ${text}` : text);
  }
  // With more than one reason on a line, each starts with what it's about, so none is matched to
  // its highlight by order alone.
  const named = reasons.size > 1;
  return (
    <>
      {parts.map(({ text, doubt, fixed, plain, landing, prose }, index) => (
        <span key={index} className={prose ? styles['prose'] : styles['part']}>
          {/* What was edited or added with no doubt on it had no highlight, so it keeps no
              highlight's room, and none wipes. */}
          <span
            className={
              doubt !== undefined
                ? styles['mark']
                : fixed && plain !== true
                  ? `${styles['cleared'] ?? ''} ${landing ? (styles['clearing'] ?? '') : ''}`
                  : undefined
            }
          >
            {text}
          </span>
          {/* The dot ends the part before it, so a wrapped line never starts with one. */}
          {index < parts.length - 1 && <span className={styles['dot']}>·</span>}
        </span>
      ))}
      {(entry.fixed === true || parts.some(({ fixed }) => fixed)) && (
        <Fixed
          landing={entry.landing === true || parts.some(({ landing }) => landing)}
          added={
            (entry.fixed === true && entry.added === true) ||
            parts.some(({ fixed, added }) => fixed === true && added === true)
          }
        />
      )}
      {fixing &&
        reasons.size === 0 &&
        entry.field !== undefined &&
        fixFieldsFor(entry.field) !== undefined && (
          <AriaButton
            className={styles['fix']}
            data-edit={entry.field}
            // Each "Edit" says what it edits, for those who move from button to button.
            aria-label={`Edit ${entry.name ?? 'this'}`}
            onPress={() => {
              if (entry.field !== undefined) fixing.start(entry.field);
            }}
          >
            Edit
          </AriaButton>
        )}
      {reasons.size > 0 && (
        <span className={styles['reasons']}>
          {[...reasons].map(([doubt, field]) => (
            <span key={doubt} className={styles['reason']}>
              <span>
                {named && <span className={styles['about']}>{about.get(doubt)}: </span>}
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
                  Fix
                </AriaButton>
              )}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

/**
 * What the person fixed on this visit: a check in the done colour, then "fixed", or "added" for
 * what fillfree hadn't found. As the fix lands the check pops in, and its word with it.
 */
function Fixed({ landing, added = false }: { landing: boolean; added?: boolean }) {
  // In by 300 ms, as the highlight wipes away.
  const play = landing ? at(1) : {};
  return (
    <span className={styles['fixed']}>
      <span
        className={`${styles['fixedCheck'] ?? ''} ${landing ? (moment['pop'] ?? '') : ''}`}
        aria-hidden="true"
        {...play}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className={landing ? moment['in'] : undefined} {...play}>
        {added ? 'Added' : 'Fixed'}
      </span>
    </span>
  );
}

/**
 * The values fillfree can find none of and the person can add: their field, the label of the row
 * they join (so a field's own label isn't said twice), and their name.
 */
const ADDABLE = [
  { field: 'contact.fullName', label: 'Contact', name: 'your name' },
  { field: 'contact.email', label: 'Contact', name: 'an email' },
  { field: 'contact.phone', label: 'Contact', name: 'a phone' },
  { field: 'contact.location', label: 'Contact', name: 'where you live' },
  { field: 'headline', label: 'Headline', name: 'a headline' },
  { field: 'summary', label: 'Summary', name: 'a summary' },
] as const;

/** The lists fillfree can find none of and the person can add to: one entry, named or a link. */
const ADDABLE_LISTS = [
  { list: 'experience', label: 'Experience', name: 'a role' },
  { list: 'education', label: 'Education', name: 'a degree' },
  { list: 'projects', label: 'Projects', name: 'a project' },
  { list: 'certifications', label: 'Certifications', name: 'a certification' },
  { list: 'languages', label: 'Languages', name: 'a language' },
  { list: 'links', label: 'Links', name: 'a link' },
] as const;

/**
 * What fillfree found none of (SPEC 4.1): one row, its names in a quiet line and one "Add", whose
 * menu opens each one's editor in place, empty. Once one's added, its own row shows it, so this
 * row names what's still missing. Quiet, so it doesn't outshout what fillfree doubts.
 */
function Missing({ profile, fixing }: { profile: Profile; fixing?: Fixing | undefined }) {
  if (fixing === undefined) return null;
  // An empty list's "Add" names the list: its entry's field is made when it's pressed, and the
  // row knows its editor by the list.
  const lists = ADDABLE_LISTS.filter(({ list }) => profile[list].length === 0).map(
    ({ list, label, name }) => ({ field: list, label, name }),
  );
  const named = (field: string) => field === 'experience' || field === 'education';
  // In the order the rows go: contact, headline, summary, roles, degrees, skills, then the rest.
  const missing = [
    ...ADDABLE.filter(({ field }) =>
      Object.values(valuesFor(profile, field)).every((value) => value === ''),
    ),
    ...lists.filter(({ field }) => named(field)),
    ...(profile.skills.length === 0
      ? [{ field: 'skills.new', label: 'Skills', name: 'skills' }]
      : []),
    ...lists.filter(({ field }) => !named(field)),
  ];
  const open = fixing.open;
  const opened = missing.find(
    ({ field }) =>
      field === open ||
      (ADDABLE_LISTS.some(({ list }) => list === field) && open?.startsWith(`${field}.`)),
  );
  if (opened) {
    return (
      <div className={styles['row']}>
        <span className={styles['label']}>{opened.label}</span>
        <FixEditor
          field={open ?? opened.field}
          fields={fixFieldsFor(open ?? opened.field) ?? []}
          start={valuesFor(profile, open ?? opened.field)}
          onDone={(values) => fixing.save(open ?? opened.field, values)}
          onCancel={fixing.cancel}
        />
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
      <div className={styles['entries']}>
        <span className={`${styles['entry'] ?? ''} ${styles['missing'] ?? ''}`}>
          <span>{`${names.charAt(0).toUpperCase()}${names.slice(1)}`}</span>
          <MenuTrigger>
            <AriaButton className={styles['fix']} data-adds aria-label="Add what wasn’t found">
              Add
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
 * One row: its label and count, the entries fillfree doubts (or the first, when it doubts none),
 * and the rest folded away under "N more". Chips, as skills are, show the first six; a doubt about
 * them all is fixed by removing the ones that aren't the person's.
 */
function Row({
  label,
  count,
  entries,
  chips,
  fixing,
}: {
  label: string;
  count?: number;
  entries: readonly Entry[];
  /** Short entries side by side, why fillfree doubts them all, if it does, and the doubt's field. */
  chips?: {
    doubt?: string | undefined;
    field: string;
    fixed?: boolean;
    added?: boolean;
    landing?: boolean;
  };
  fixing?: Fixing | undefined;
}) {
  const [open, setOpen] = useState(false);
  const flagged = entries.filter(standsOut);
  const folded = chips ? entries.slice(0, 6) : flagged.length > 0 ? flagged : entries.slice(0, 1);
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
          onDone={(values) => fixing.save(field, values)}
          onCancel={fixing.cancel}
        />
      </div>
    );
  }
  return (
    <div className={styles['row']}>
      <span className={styles['label']}>
        {count === undefined ? label : `${label} · ${String(count)}`}
      </span>
      <div className={chips ? styles['chips'] : styles['entries']}>
        {shown.map(({ key, parts, ...rest }) =>
          chips ? (
            <span key={key} className={styles['chip']} data-doubted={chips.doubt !== undefined}>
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
            {open ? 'Show fewer' : `${String(more)} more`}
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
                  Fix
                </AriaButton>
              )}
            </span>
          </span>
        )}
        {chips?.fixed === true && (
          <Fixed landing={chips.landing === true} added={chips.added === true} />
        )}
        {chips !== undefined && chips.doubt === undefined && fixing && (
          <AriaButton
            className={styles['fix']}
            data-edit={chips.field}
            aria-label={`Edit ${label.toLowerCase()}`}
            onPress={() => {
              fixing.start(chips.field);
            }}
          >
            Edit
          </AriaButton>
        )}
      </div>
    </div>
  );
}

/** Each doubt that names something in this profile, so the title counts only what's on screen. */
export function doubtsIn(profile: Profile, unsure: readonly Unsure[]): Unsure[] {
  const ids = new Set([...profile.experience, ...profile.education].map(({ id }) => id));
  return unsure.filter(({ field }) => {
    const [list, id] = field.split('.');
    return list === 'experience' || list === 'education' ? ids.has(id ?? '') : true;
  });
}

/**
 * Onboarding's step 3, "check your profile" (SPEC 4.1), built to the onboarding reference: what
 * fillfree read from the resume, grouped, with counts. Only what it doubts is on the highlighter,
 * each with its reason; the rest is folded away. "looks right" vouches for all of it; "fix these
 * later" goes on and leaves the doubts for later.
 */
export function ProfileStep({
  profile,
  unsure,
  onLooksRight,
  onLater,
  onFix,
  onRemove,
}: {
  profile: Profile;
  unsure: readonly Unsure[];
  onLooksRight: () => void;
  onLater: () => void;
  /** Keeps the person's fix of a doubt; the profile and the doubts then come in fixed. */
  onFix?: (field: string, values: Record<string, string>) => Promise<void>;
  /** Takes an entry out of the profile; the profile then comes in without it. */
  onRemove?: (target: Removing) => Promise<void>;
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
    landing: fixedHere.has(field) && landed === field,
  });
  const { contact, experience, education, skills } = profile;
  const { city, region, country } = contact.location;
  const contactParts = [
    { text: contact.fullName, ...about('contact.fullName') },
    { text: contact.email, ...about('contact.email') },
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
  // or "looks right" when none is left; closed unkept, back to the "fix" that opened it. A line
  // opened with "Edit" gives focus back to its "Edit" either way.
  const [open, setOpen] = useState<string>();
  const panel = useRef<HTMLElement>(null);
  const looksRight = useRef<HTMLButtonElement>(null);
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
  useEffect(() => {
    const after = focusAfter.current;
    if (after === undefined) return;
    focusAfter.current = undefined;
    // After an edit or an add: its "Edit"; else, for an add left unkept, "Not found"'s "Add" that
    // opened it; else its line's "Edit" (a kept phone's is the contact line's);
    // else, while something is still missing, that "Add", in order.
    const find = (selector: string) => panel.current?.querySelector<HTMLElement>(selector);
    const target =
      after.edit === undefined
        ? find(after.fix === undefined ? '[data-fix]' : `[data-fix="${CSS.escape(after.fix)}"]`)
        : (find(`[data-edit="${CSS.escape(after.edit)}"]`) ??
          (after.added === true && after.kept !== true ? find('[data-adds]') : null) ??
          find(`[data-edit="${CSS.escape(after.edit.split('.')[0] ?? after.edit)}"]`) ??
          find('[data-adds]'));
    (target ?? looksRight.current)?.focus();
  }, [closed]);
  const close = (after: After = {}) => {
    focusAfter.current = { ...after, added: fromMissing.current };
    fromMissing.current = false;
    setOpen(undefined);
    setClosed((times) => times + 1);
  };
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
                  await onRemove(target);
                  const { edit, fix } = beside?.dataset ?? {};
                  close(edit !== undefined ? { edit } : fix !== undefined ? { fix } : {});
                },
              }),
        };
  const plain = (list: readonly { id: string; name: string }[]) =>
    list.map(({ id, name }) => ({ key: id, parts: [{ text: name }] }));
  /** A line of one value, edited whole by its list and id ("links.link-0") and named for it. */
  const single = (list: string, id: string, text: string) => ({
    key: id,
    ...line(`${list}.${id}`, text),
    parts: [{ text }],
  });
  const others = [
    [
      'Projects',
      profile.projects.map(({ id, name, highlights }) => ({
        ...single('projects', id, name),
        parts: [{ text: name }, ...pointsPart(highlights)],
      })),
    ],
    [
      'Certifications',
      profile.certifications.map(({ id, name }) => single('certifications', id, name)),
    ],
    ['Languages', profile.languages.map(({ id, name }) => single('languages', id, name))],
    ['Links', profile.links.map(({ id, url }) => single('links', id, url))],
  ] as const;

  const count = doubtsIn(profile, unsure).length;
  return (
    <>
      <section
        ref={panel}
        aria-label="What fillfree read"
        className={`${styles['panel'] ?? ''} ${moment['up'] ?? ''}`}
        {...at(1)}
      >
        {contactParts.length > 0 && (
          <Row
            label="Contact"
            entries={[
              { key: 'contact', ...line('contact', 'contact details'), parts: contactParts },
            ]}
            fixing={fixing}
          />
        )}
        {profile.headline !== '' && (
          <Row
            label="Headline"
            entries={[
              {
                key: 'headline',
                ...line('headline', 'headline'),
                parts: [{ text: profile.headline, ...about('headline') }],
              },
            ]}
            fixing={fixing}
          />
        )}
        {/* Its start only: the whole of it is the editor's to show. */}
        {profile.summary !== '' && (
          <Row
            label="Summary"
            entries={[
              {
                key: 'summary',
                ...line('summary', 'summary'),
                parts: [{ text: preview(profile.summary), prose: true, ...about('summary') }],
              },
            ]}
            fixing={fixing}
          />
        )}
        {roles.length > 0 && (
          <Row label="Experience" count={roles.length} entries={roles} fixing={fixing} />
        )}
        {degrees.length > 0 && (
          <Row label="Education" count={degrees.length} entries={degrees} fixing={fixing} />
        )}
        {skills.length > 0 && (
          <Row
            label="Skills"
            count={skills.length}
            entries={plain(skills)}
            chips={{ ...about('skills') }}
            fixing={fixing}
          />
        )}
        {others.map(
          ([label, entries]) =>
            entries.length > 0 && (
              <Row
                key={label}
                label={label}
                count={entries.length}
                entries={entries}
                fixing={fixing}
              />
            ),
        )}
        <Missing profile={profile} fixing={fixing} />
      </section>
      <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
        <Button variant="primary" onPress={onLooksRight} ref={looksRight}>
          Looks right
        </Button>
        {count > 0 && (
          <Button variant="link" onPress={onLater}>
            Fix these later
          </Button>
        )}
      </div>
    </>
  );
}

const infoIcon = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
);

/**
 * The profile step's page: the profile the resume filled, read before anything shows, so nothing
 * moves as it arrives; the title counts what needs a look ("check these 3."). Enter is "looks
 * right".
 */
export function CheckProfile({
  profiles,
  summary,
  bar,
  onLooksRight,
  onLater,
  missing,
  onFix,
  onRemove,
  onRestore,
}: {
  profiles: Pick<ProfilesRepository, 'get'>;
  summary: ResumeSummary;
  bar: ReactNode;
  onLooksRight: () => void;
  onLater: () => void;
  /** What shows when the profile the resume filled is gone. */
  missing: ReactNode;
  /** Keeps a fix and drops its doubt; resolves with the profile as it now is. */
  onFix: (field: string, values: Record<string, string>) => Promise<Profile>;
  /** Takes an entry out; resolves with the profile without it and the entry, or nothing if it's gone. */
  onRemove: (field: string) => Promise<{ profile: Profile; removed: Removed } | undefined>;
  /** Puts a removed entry back where it was; resolves with the profile as it now is. */
  onRestore: (removed: Removed) => Promise<Profile>;
}) {
  /** Undefined while it's read; null when it's gone. */
  const [profile, setProfile] = useState<Profile | null>();
  useEffect(() => {
    let shown = true;
    void profiles.get(summary.profileId).then((found) => {
      if (shown) setProfile(found ?? null);
    });
    return () => {
      shown = false;
    };
  }, [profiles, summary.profileId]);
  useEnterToContinue(onLooksRight, Boolean(profile));
  // As a fix lands, the title's old count fades out and the new one in (SPEC 4.1's small
  // moment), as the highlight finishes wiping off what was fixed (420 ms), so the number never
  // says it's fixed while it's still marked; the old one leaves
  // the page once the new one is in.
  const [before, setBefore] = useState<number>();
  const count = profile ? doubtsIn(profile, summary.unsure).length : 0;
  useEffect(() => {
    if (before === undefined || before === count) return;
    const gone = setTimeout(() => {
      setBefore(undefined);
    }, 800);
    return () => {
      clearTimeout(gone);
    };
  }, [before, count]);
  if (profile === null) return missing;
  if (profile === undefined) return null;
  const number =
    before !== undefined && before !== count ? (
      <span key={`${String(before)}-${String(count)}`} className={styles['count']}>
        <span aria-hidden="true" className={moment['out']} {...at(3)}>
          {`${String(before)}.`}
        </span>
        <span className={moment['in']} {...at(4)}>{`${String(count)}.`}</span>
      </span>
    ) : (
      `${String(count)}.`
    );
  return (
    <StepPage
      bar={bar}
      title={
        count > 0 ? (
          <>
            {count === 1 ? 'check this' : 'check these'}{' '}
            <Highlighter size="step" sweepAt={0}>
              {number}
            </Highlighter>
          </>
        ) : (
          <>
            nothing to{' '}
            <Highlighter size="step" sweepAt={0}>
              check.
            </Highlighter>
          </>
        )
      }
      lead={
        count > 0
          ? 'This is what fillfree read from your resume. Only the highlighted bits need a look.'
          : 'This is what fillfree read from your resume.'
      }
      footer={
        <>
          {infoIcon}
          fillfree never adds anything that isn’t in your resume.
        </>
      }
    >
      <ProfileStep
        profile={profile}
        unsure={summary.unsure}
        onLooksRight={onLooksRight}
        onLater={onLater}
        onFix={async (field, values) => {
          setBefore(count);
          setProfile(await onFix(field, values));
        }}
        onRemove={async ({ field, line, name }) => {
          const taken = await onRemove(field);
          if (taken === undefined) return;
          setBefore(count);
          setProfile(taken.profile);
          showToast({
            text: `Removed ${name}.`,
            undo: async () => {
              const back = await onRestore(taken.removed);
              // Back where it was, its "Edit" (or its "Fix") has focus. The line is drawn at once,
              // so it takes focus before the toast closes and the region hands focus back.
              flushSync(() => {
                setProfile(back);
              });
              document
                .querySelector<HTMLElement>(
                  `[data-edit="${CSS.escape(line)}"], [data-fix^="${CSS.escape(line)}."]`,
                )
                ?.focus();
            },
          });
        }}
      />
      <Toasts />
    </StepPage>
  );
}
