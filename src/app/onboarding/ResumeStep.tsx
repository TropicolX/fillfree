import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import type { ResumeSummary } from '../../resume/summary';
import { Button } from '../../ui/components/Button';
import { ErrorCode } from '../../errors/Failure';
import { at } from '../../ui/components/moment';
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

/** Before a file: a resume as fillfree reads one, a page with what matters on the highlighter. */
const pageDrawing = (
  <span className={styles['page']} aria-hidden="true">
    <span className={styles['marked']} />
    <span className={styles['rule']} />
    <span className={styles['rule']} />
    <span className={styles['marked']} />
    <span className={styles['rule']} />
  </span>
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
function messageOf(state: Exclude<ResumeState, { status: 'empty' }>): [string, string] {
  if (state.status === 'reading')
    return ['Got it.', 'Keep going. It’ll be ready by the next step.'];
  if (state.status === 'error') return ['', state.message];
  const counts = countsOf(state.summary.counts);
  return counts === ''
    ? ['Read.', 'You’ll check what it found in step 3.']
    : ['Read.', `Found ${counts}. You’ll check them in step 3.`];
}

/** Beside the file's size. "Read." is the message's own first word, so this doesn't say it too. */
const metaOf = {
  reading: 'Reading it on this device',
  read: 'on this device',
  error: 'Couldn’t read it',
} as const;

/* Each box fills a stagger after the one before, once the file has landed beside them. */
const FILLS_AT = [2, 3, 4] as const;

/**
 * What the read found, in boxes like a filled form's, where the brand's field was filling: the
 * field's text is theirs now. The boxes come with the card, then each fills, one after another.
 */
function FoundFields({ found }: { found: Found }) {
  const { name, role, skills, more } = found;
  const rows: [string, ReactNode][] = [];
  // Each box's words in a span of their own: an ellipsis is drawn only in a box that clips its
  // own text, never in the flex row that keeps "and 2 more" beside the skills.
  const words = (text: string) => <span className={styles['words']}>{text}</span>;
  if (name !== undefined) rows.push(['Name', words(name)]);
  if (role !== undefined) rows.push(['Role', words(role)]);
  if (skills.length > 0) {
    rows.push([
      'Skills',
      <>
        {words(skills.join(', '))}
        {more > 0 && <span className={styles['more']}> and {more} more</span>}
      </>,
    ]);
  }
  return (
    <dl className={styles['found']}>
      {rows.map(([label, value], index) => (
        <div key={label} className={styles['row']}>
          <dt className={styles['label']}>{label}</dt>
          <dd className={styles['box']}>
            <span
              className={`${styles['value'] ?? ''} ${moment['in'] ?? ''}`}
              {...at(FILLS_AT[index] ?? 4)}
            >
              {value}
            </span>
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
  onFile,
  onContinue,
  onSkip,
}: {
  state: ResumeState;
  onFile: (file: File) => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const dragging = useWholePageDrop(onFile);
  const given = state.status === 'reading' || state.status === 'read';
  useEnterToContinue(onContinue, given);
  const message = state.status === 'empty' ? ['', ''] : messageOf(state);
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
        {state.status === 'read' && state.found !== undefined && foundAny(state.found) ? (
          <FoundFields key={state.summary.readAt} found={state.found} />
        ) : (
          given && (
            // The brand's field, filling as fillfree reads the file, and full once it's read where
            // there's nothing found to show: only once there's a file, or an empty field reads as a
            // box to type in.
            <div className={styles['field']} aria-hidden="true">
              <div key={`${state.file.name}-${String(state.file.size)}`} className={styles['fill']}>
                <span className={styles['ink']} />
                <span className={styles['caret']} />
              </div>
            </div>
          )
        )}
        <div className={styles['body']}>
          {state.status === 'empty' ? (
            <>
              <div className={styles['file']}>
                {pageDrawing}
                <p className={styles['prompt']}>
                  <strong>Drop it anywhere on this page,</strong> or choose it from your files.
                </p>
              </div>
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
                  {state.status === 'read' && (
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
                    {metaOf[state.status]}
                  </span>
                </span>
              </div>
              <div className={styles['said']}>
                <p className={styles['message']}>
                  {message[0] !== '' && <strong>{message[0]} </strong>}
                  {message[1]}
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
      <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
        {given ? (
          <Button variant="primary" onPress={onContinue}>
            Continue
          </Button>
        ) : (
          <Button variant="link" onPress={onSkip}>
            Skip for now
          </Button>
        )}
      </div>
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
