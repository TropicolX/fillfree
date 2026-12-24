import { type CSSProperties, Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import type { ResumeSummary } from '../../resume/summary';
import { Button } from '../../ui/components/Button';
import { ErrorCode } from '../../errors/Failure';
import { at, timeOf } from '../../ui/components/moment';
import landing from '../../ui/components/landing.module.css';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import { foundAny, type Found } from './found';
import styles from './resume-step.module.css';
import { addressOf } from './steps';
import { DOT } from '../../lib/text';

/** The file as the step shows it. */
export interface ShownFile {
  name: string;
  size: number;
}

/** Where the resume step is: nothing yet, reading, read, or a file it couldn't read. */
export type ResumeState =
  | { status: 'empty' }
  | { status: 'reading'; file: ShownFile }
  | {
      status: 'read';
      file: ShownFile;
      summary: ResumeSummary;
      fresh?: boolean;
      /** What it found, for the card to show; left out where the profile couldn't be read. */
      found?: Found;
    }
  | { status: 'error'; file: ShownFile; message: string; code?: string };

const ACCEPTED = [
  'application/pdf',
  '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.docx',
];

/** A file's size as people read it: "182 KB", "2.4 MB". */
export function sizeOf(bytes: number): string {
  if (bytes < 1_000_000) return `${String(Math.max(1, Math.round(bytes / 1000)))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** What a read found, leaving out what it found none of: "4 roles, 2 degrees and 23 skills". */
export function countsOf({ roles, degrees, skills }: ResumeSummary['counts']): string {
  const found: [number, string][] = [
    [roles, 'role'],
    [degrees, 'degree'],
    [skills, 'skill'],
  ];
  const parts = found
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${String(count)} ${word}${count === 1 ? '' : 's'}`);
  const last = parts.pop();
  if (last === undefined) return '';
  return parts.length === 0 ? last : `${parts.join(', ')} and ${last}`;
}

/**
 * Keeps a file dragged anywhere over the page from opening in the tab, says it can be dropped,
 * and hands over the first file dropped (SPEC 4.1: the whole page is a drop target).
 */
function useWholePageDrop(onFile: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(onFile);
  useEffect(() => {
    latest.current = onFile;
  }, [onFile]);
  useEffect(() => {
    let inside = 0;
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      inside++;
      setDragging(true);
    };
    const over = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      inside = Math.max(0, inside - 1);
      if (inside === 0) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      inside = 0;
      setDragging(false);
      const file = event.dataTransfer?.files[0];
      if (file) latest.current(file);
    };
    addEventListener('dragenter', enter);
    addEventListener('dragover', over);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragover', over);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  }, []);
  return dragging;
}

const documentIcon = (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </svg>
);

const checkIcon = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** What the step says under the file, as the read goes: its first words in bold, then the rest. */
function messageOf(
  state: Exclude<ResumeState, { status: 'empty' }>,
  writing: boolean,
): [string, string] {
  if (state.status === 'reading' || (writing && state.status === 'read'))
    return ['Got it.', 'Keep going. It’ll be ready by the next step.'];
  if (state.status === 'error') return ['', state.message];
  const counts = countsOf(state.summary.counts);
  return counts === ''
    ? ['Read.', 'You’ll check what it found in step 3.']
    : ['Read.', `Found ${counts}. You’ll check them in step 3.`];
}

/**
 * A message's sentences, each kept whole on its line where there's room for it, so a line breaks
 * between two before it breaks one; its first words in bold, with the first.
 */
function Sentences({ message: [lead, rest] }: { message: [string, string] }) {
  const [first = '', ...others] = rest.split(/(?<=[.!?])\s+/);
  return (
    <>
      <span className={styles['sentence']}>
        {lead !== '' && <strong>{lead} </strong>}
        {first}
      </span>
      {others.map((sentence) => (
        <Fragment key={sentence}>
          {' '}
          <span className={styles['sentence']}>{sentence}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Beside the file's size. "Read." is the message's own first word, so this doesn't say it too. */
const metaOf = {
  reading: 'Reading it on this device',
  read: 'on this device',
  error: 'Couldn’t read it',
} as const;

/**
 * The fields a form asks first, each the stagger its highlighter starts at, one after another once
 * a file has landed beside them, and its words on a later visit.
 */
const FIELDS = [
  { label: 'Name', at: 2 },
  { label: 'Role', at: 3 },
  { label: 'Skills', at: 4 },
] as const;

/**
 * How long a read on this visit takes to be written into the boxes, in milliseconds: until the
 * last box it found words for is written (DESIGN 5.4, the resume step's read), when the words that
 * say it's read come in. No time with reduced motion or the system's colours forced, where the
 * words are simply there, or with nothing found to write.
 */
export function writingTime(found: Found | undefined): number {
  const turns =
    found !== undefined && foundAny(found)
      ? wordsOf(found).filter((words) => words !== undefined).length
      : 0;
  const still =
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    matchMedia('(forced-colors: active)').matches;
  if (still || turns === 0) return 0;
  return timeOf('--moment-stagger', 100) + timeOf('--moment-type', 500) * turns;
}

/** The words for each of FIELDS that a read found; undefined where the resume gave none. */
function wordsOf({ name, role, skills, more }: Found): (ReactNode | undefined)[] {
  // Each box's words in a span of their own: an ellipsis is drawn only in a box that clips its
  // own text, never in the flex row that keeps "and 2 more" beside the skills.
  const words = (text: string) => <span className={styles['words']}>{text}</span>;
  return [
    name === undefined ? undefined : words(name),
    role === undefined ? undefined : words(role),
    skills.length === 0 ? undefined : (
      <>
        {words(skills.join(', '))}
        {more > 0 && <span className={styles['more']}> and {more} more</span>}
      </>
    ),
  ];
}

/**
 * The start of the person's profile, the box to drop a resume in: the fields a form asks first,
 * and what fillfree reads into them. Before a file, each holds a bar where its words will go.
 * While the file is read, the brand's highlighter runs over the bars, one after another. Once it's
 * read on this visit, the boxes it found words for fill one after another, as a form does, and a
 * box the resume gave nothing for says so at once; with nothing to show, the bars fill to their
 * ends. One drawing in every state, so nothing moves as a file lands.
 */
function ProfileFields({ state }: { state: ResumeState }) {
  const found =
    state.status === 'read' && state.found !== undefined && foundAny(state.found)
      ? wordsOf(state.found)
      : undefined;
  // Whether a file is read on this visit: then each box with words is written in, in turn, on the
  // highlighter with a caret at its end, and once all are, it wipes off them. On a later visit they
  // fade in, unmarked.
  const [readHere, setReadHere] = useState(false);
  if (state.status === 'reading' && !readHere) setReadHere(true);
  // Each box's turn among those with words, and how many take one.
  const turns = found?.filter((words) => words !== undefined).length ?? 0;
  const turnOf = (index: number) =>
    found?.slice(0, index).filter((words) => words !== undefined).length ?? 0;
  return (
    // Until there's something found, it's a picture: the words beside it say what to do.
    <dl className={styles['found']} aria-hidden={found === undefined || undefined}>
      {FIELDS.map(({ label, at: stagger }, index) => (
        <div key={label} className={styles['row']}>
          <dt className={styles['label']}>{label}</dt>
          <dd className={styles['box']}>
            {found === undefined ? (
              // Drawn afresh for each file, so a second one's highlighter runs from the start, as
              // the first's did, not from where the first's ended.
              <span
                key={
                  state.status === 'empty' ? '' : `${state.file.name}-${String(state.file.size)}`
                }
                className={styles['bar']}
              >
                <span className={styles['ink']} {...at(stagger)} />
              </span>
            ) : (
              <span
                key={state.status === 'read' ? state.summary.readAt : undefined}
                className={`${styles['mark'] ?? ''} ${
                  readHere
                    ? found[index] === undefined
                      ? ''
                      : `${landing['landing'] ?? ''} ${landing['typed'] ?? ''}`
                    : (moment['in'] ?? '')
                }`}
                {...(readHere
                  ? {
                      style: {
                        '--slot': String(turnOf(index)),
                        '--of': String(turns),
                      } as CSSProperties,
                    }
                  : at(stagger))}
              >
                <span
                  className={`${styles['value'] ?? ''} ${
                    readHere && found[index] !== undefined ? (landing['ink'] ?? '') : ''
                  }`}
                >
                  {found[index] ?? <span className={styles['none']}>Not found</span>}
                </span>
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Onboarding's resume step (SPEC 4.1, step 2): a PDF or Word file dropped anywhere on the page or
 * chosen, read on this device while the person keeps going. Its title and lead are the page's.
 */
export function ResumeStep({
  state,
  writing = false,
  onFile,
  onContinue,
  onSkip,
}: {
  state: ResumeState;
  /**
   * Whether a read on this visit is still being written into the boxes (`writingTime`): until it
   * is, the words beside them say it's being read, as the page's do, so none says it's read while
   * a box is still empty.
   */
  writing?: boolean;
  onFile: (file: File) => void;
  onContinue: () => void;
  /**
   * The way on without a file, "Go on without a resume", saying what it skips where the top bar's
   * "Skip setup" skips the rest of setup. Left out on a visit, where the top bar's leads back.
   */
  onSkip?: () => void;
}) {
  const dragging = useWholePageDrop(onFile);
  const given = state.status === 'reading' || state.status === 'read';
  useEnterToContinue(onContinue, given);
  const message: [string, string] = state.status === 'empty' ? ['', ''] : messageOf(state, writing);
  // The file's check and line say it's read once it's written in.
  const read = state.status === 'read' && !writing;
  const meta =
    state.status === 'empty'
      ? ''
      : metaOf[state.status === 'read' && writing ? 'reading' : state.status];
  const choose = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onFile(file);
  };
  return (
    <>
      <section
        aria-label="Your resume file"
        className={`${styles['zone'] ?? ''} ${moment['up'] ?? ''}`}
        data-status={state.status}
        data-dragging={dragging || undefined}
        {...at(1)}
      >
        <ProfileFields state={state} />
        <div className={styles['body']}>
          {state.status === 'empty' ? (
            <>
              <p className={styles['prompt']}>
                <strong>Drop it anywhere on this page,</strong> or choose it from your files.
              </p>
              <FileTrigger acceptedFileTypes={ACCEPTED} onSelect={choose}>
                <Button variant="primary">Choose a file</Button>
              </FileTrigger>
            </>
          ) : (
            <>
              <div
                key={`${state.file.name}-${String(state.file.size)}`}
                className={`${styles['file'] ?? ''} ${moment['drop'] ?? ''}`}
              >
                <span className={styles['tile']}>
                  {documentIcon}
                  {read && (
                    <span className={`${styles['check'] ?? ''} ${moment['pop'] ?? ''}`}>
                      {checkIcon}
                    </span>
                  )}
                </span>
                <span className={styles['names']}>
                  <span className={styles['name']}>{state.file.name}</span>
                  <span className={styles['meta']}>
                    {sizeOf(state.file.size)}
                    {DOT}
                    {meta}
                  </span>
                </span>
              </div>
              <div className={styles['said']}>
                <p className={styles['message']}>
                  <Sentences message={message} />
                </p>
                {state.status === 'error' && state.code !== undefined && (
                  <ErrorCode error={{ code: state.code }} step="resume" />
                )}
              </div>
              <FileTrigger acceptedFileTypes={ACCEPTED} onSelect={choose}>
                <Button variant={state.status === 'error' ? 'primary' : 'link'}>
                  Choose a different file
                </Button>
              </FileTrigger>
            </>
          )}
        </div>
      </section>
      {/* A way to make a resume, until there's one in: then it's only in the way of going on. */}
      {!given && (
        <p className={`${styles['hint'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
          No resume? On your LinkedIn profile, open More (or Resources), then Save to PDF, and drop
          that file here. Or <a href={addressOf('profile')}>type the basics</a>.
        </p>
      )}
      {(given || onSkip !== undefined) && (
        <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
          {given ? (
            <Button variant="primary" onPress={onContinue}>
              Continue
            </Button>
          ) : (
            <Button variant="link" onPress={onSkip}>
              Go on without a resume
            </Button>
          )}
        </div>
      )}
      {/* Always on the page, so a screen reader hears each change, not only what was there first. */}
      <p role="status" className={styles['spoken']}>
        {message.join(' ').trim()}
      </p>
      {dragging && (
        <div className={styles['overlay']} aria-hidden="true">
          <p className={styles['overlayText']}>Let go, and fillfree reads it on this device.</p>
        </div>
      )}
    </>
  );
}
