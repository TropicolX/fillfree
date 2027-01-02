import { Fragment, type ReactNode, useState } from 'react';
import { FileTrigger, VisuallyHidden } from 'react-aria-components';
import { ErrorCode } from '../../errors/Failure';
import { MakeRoom } from '../../errors/MakeRoom';
import type { Profile } from '../../profiles/profile';
import type { ResumeSummary } from '../../resume/summary';
import { Button } from '../../ui/components/Button';
import { Waiting } from '../../ui/components/Waiting';
import { type Basics, basicsOf } from './basics';
import { BasicsForm } from './BasicsForm';
import desk from './desk.module.css';
import { useEnterToContinue } from './enter';
import { OwnPaper } from './OwnPaper';
import { ACCEPTED, useWholePageDrop } from './resume-file';
import { countsOf, type Unread } from './resume-words';
import { Acts, StepPage } from './StepPage';
import type { StepId } from './steps';
import styles from './step.module.css';

/** Where the resume step is: nothing yet, reading, read, or a file it couldn't read. */
export type ResumeState = {
  /** What was last read and kept, whatever has come of a file given since. */
  summary?: ResumeSummary | undefined;
} & (
  | { status: 'empty' }
  | { status: 'reading'; fileName: string }
  | { status: 'read'; fileName: string; summary: ResumeSummary }
  | {
      status: 'unread';
      fileName: string;
      unread: Unread;
      /** The step they had gone on to as it failed. */
      at?: StepId | undefined;
    }
);

/** What's still in doubt in their details: only where the last resume kept went into them. */
export const doubtsOf = ({ summary }: ResumeState, own: Profile | undefined) =>
  summary !== undefined && summary.profileId === own?.id ? summary.unsure : [];

/** True, and no more than is: what's read goes to an AI only once one is connected. */
const WHERE_IT_STAYS = 'It’s read on this device, and stays here unless you connect an AI.';

/**
 * Setup's resume step (SPEC 4.1, step 2): a PDF or Word file dropped anywhere on the page or chosen,
 * read onto their own paper on this device while the person keeps going; or, with none to hand, the
 * basics typed onto it (DESIGN.md section 7, "Setup on their own paper").
 */
export function ResumeStep({
  bar,
  state,
  own,
  onFile,
  onContinue,
  onSkip,
  onBasics,
}: {
  bar: ReactNode;
  state: ResumeState;
  /** The profile it's read into, as it's kept now. */
  own: Profile | undefined;
  onFile: (file: File) => void;
  onContinue: () => void;
  /** The way on without one. Left out on a visit, where the bar's way out leads back. */
  onSkip?: () => void;
  /** Keeps the basics typed and goes on; rejects where they can't be kept. */
  onBasics: (basics: Basics) => Promise<void>;
}) {
  const [isTyping, setTyping] = useState(false);
  const given = (file: File) => {
    setTyping(false);
    onFile(file);
  };
  const dragging = useWholePageDrop(given);
  const canGoOn = state.status === 'reading' || state.status === 'read';
  useEnterToContinue(onContinue, canGoOn);
  const choose = (files: FileList | null) => {
    const file = files?.[0];
    if (file) given(file);
  };
  const chooser = (words: string, look: 'big' | 'link') => (
    <FileTrigger acceptedFileTypes={ACCEPTED} onSelect={choose}>
      <Button variant={look === 'big' ? 'primary' : 'link'} big>
        {words}
      </Button>
    </FileTrigger>
  );
  const onwards = (
    <Button variant="primary" big onPress={onContinue}>
      Continue
    </Button>
  );
  const basics = (
    <Button
      variant="link"
      big
      onPress={() => {
        setTyping(true);
      }}
    >
      Type the basics
    </Button>
  );
  const without = (which: 'one' | 'it') =>
    onSkip !== undefined && (
      <Button variant="link" onPress={onSkip}>
        {`Go on without ${which}`}
      </Button>
    );

  const paper = (
    <OwnPaper
      className={desk['own']}
      // One that couldn't be read changed nothing: what was read before it is still theirs.
      profile={state.status === 'reading' ? undefined : own}
      unsure={doubtsOf(state, own)}
      isComing={state.status === 'reading'}
      box={
        dragging
          ? { says: 'Let go', also: 'It’s read on this device.' }
          : { says: 'Drop it here', also: 'or anywhere on this page' }
      }
      isOver={dragging}
    />
  );

  // What's typed stays on its sheet, whatever is carried over the page.
  if (dragging && !isTyping) {
    return <StepPage bar={bar} state="over" title="let go." lead={WHERE_IT_STAYS} desk={paper} />;
  }
  if (isTyping) {
    return (
      <StepPage
        bar={bar}
        state="typing"
        title={dragging ? 'let go.' : 'type the basics.'}
        lead={
          dragging
            ? WHERE_IT_STAYS
            : 'Your name and your last job fill more of a form than you’d think. You can add the rest later.'
        }
        desk={<BasicsForm start={basicsOf(own)} onKeep={onBasics} />}
        deskAs="part"
      >
        <Acts>
          <Button
            variant="link"
            big
            onPress={() => {
              setTyping(false);
            }}
          >
            Use a file instead
          </Button>
        </Acts>
      </StepPage>
    );
  }
  if (state.status === 'reading') {
    return (
      <StepPage
        bar={bar}
        state="reading"
        title="got it."
        lead={<Waiting>{`Reading ${state.fileName} on this device`}</Waiting>}
        desk={paper}
        footer="You don’t have to wait. It’ll be ready by the next step."
      >
        <Acts>{onwards}</Acts>
      </StepPage>
    );
  }
  if (state.status === 'read') {
    const counts = countsOf(state.summary.counts);
    return (
      <StepPage
        bar={bar}
        state="read"
        title={
          counts.length === 0
            ? 'your resume is read.'
            : // Each count keeps its noun, wherever the line breaks.
              counts.map((each, index) => (
                <Fragment key={each}>
                  {index > 0 && ' '}
                  <span className={styles['whole']}>
                    {each}
                    {index === counts.length - 1 ? '.' : ','}
                  </span>
                </Fragment>
              ))
        }
        lead="That’s what your resume says. You’ll check it in step 3."
        desk={paper}
        says={`Your resume is read${counts.length === 0 ? '' : `: ${counts.join(', ')}`}.`}
      >
        <Acts>
          {onwards}
          {chooser('Use another file', 'link')}
        </Acts>
      </StepPage>
    );
  }
  if (state.status === 'unread') {
    const { title, lead, code } = state.unread;
    return (
      <StepPage
        bar={bar}
        state={`unread ${state.fileName}`}
        title={title}
        lead={lead}
        desk={paper}
        footer={
          <>
            {without('it')}
            {code !== undefined && <MakeRoom code={code} step="resume" />}
            {code !== undefined && <ErrorCode error={{ code }} step="resume" />}
          </>
        }
      >
        <VisuallyHidden role="alert">{`${title} ${lead}`}</VisuallyHidden>
        <Acts>
          {chooser('Choose another file', 'big')}
          {basics}
        </Acts>
      </StepPage>
    );
  }
  return (
    <StepPage
      bar={bar}
      state="empty"
      title="drop your resume."
      lead={`PDF or Word. ${WHERE_IT_STAYS}`}
      desk={paper}
      footer={
        <>
          <p>No file? On LinkedIn, More on your own profile saves it as a PDF.</p>
          {without('one')}
        </>
      }
    >
      <Acts>
        {chooser('Choose a file', 'big')}
        {basics}
      </Acts>
    </StepPage>
  );
}
