import type { Profile } from '../../profiles/profile';
import { AskSheet, type Asked } from './AskSheet';
import desk from './desk.module.css';
import { OwnPaper } from './OwnPaper';
import { doubtsOf, type ResumeState } from './ResumeStep';

/**
 * What lies on the desk as an AI is connected: their own paper, which goes on filling from a resume
 * still being read, and in front of it an employer's question waiting for its answer.
 */
export const AiDesk = ({
  own,
  resume,
  asked,
  isStill,
}: {
  /** The profile their resume filled, as it's kept now. */
  own: Profile | undefined;
  resume: ResumeState;
  asked: Asked;
  /** One thing moves at a time: still while a way in is followed beside it. */
  isStill: boolean;
}) => (
  <>
    <OwnPaper
      className={desk['own']}
      profile={resume.status === 'reading' ? undefined : own}
      unsure={doubtsOf(resume, own)}
      isComing={resume.status === 'reading'}
      isStill={isStill}
    />
    <AskSheet className={desk['front']} asked={asked} />
  </>
);
