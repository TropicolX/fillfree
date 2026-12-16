import { Highlighter } from '../../ui/components/Brand';
import { BrandPerson } from '../../ui/components/BrandPerson';
import { Button } from '../../ui/components/Button';
import { HeadWays, PageHead } from '../PageHead';
import { NO_PROFILE, profileLine, profileSentence } from './head-words';

/*
 * The Profiles page's head (DESIGN 7, "The Profiles head"): how many lines setup doubted are left
 * to check in the profile shown, and "Check the first one" as the white pill, opening the first,
 * with "New profile" after "or"; with none to check, how much of the profile is filled in, and
 * "New profile" is the pill. With no profile, it's the page's empty state, its pill "Add your
 * resume".
 */

/** What the head is about, once the profiles are read. */
export interface HeadRead {
  /** The lines on the highlighter in the profile shown. */
  toCheck: number;
  /** How many profiles are kept. */
  profiles: number;
  /** How many of the profile's parts have something in them, of the parts "Not found" names. */
  filled: number;
}

export function ProfilesHead({
  shown,
  onCheck,
  onNew,
  onAdd,
}: {
  /** The profiles while they're read, when they can't be, with none, or what's read. */
  shown: 'loading' | 'unread' | 'none' | HeadRead;
  /** Opens the first line left to check. */
  onCheck: () => void;
  /** Opens "New profile". */
  onNew: () => void;
  /** Opens setup's resume step, for someone with no profile yet. */
  onAdd: () => void;
}) {
  const picture = <BrandPerson />;
  if (shown === 'loading') return <PageHead title="Profiles" counting picture={picture} />;
  // It can't be read: the body says so.
  if (shown === 'unread') return <PageHead title="Profiles" picture={picture} />;
  if (shown === 'none')
    return (
      <PageHead
        title="Profiles"
        line={
          <>
            no profile <Highlighter size="step">yet.</Highlighter>
          </>
        }
        sentence={NO_PROFILE}
        picture={picture}
      >
        <HeadWays
          main={
            <Button variant="cta" onPress={onAdd}>
              Add your resume
            </Button>
          }
        />
      </PageHead>
    );

  const { toCheck, profiles, filled } = shown;
  const { before, lit, after } = profileLine(toCheck, filled);
  const make = (variant: 'cta' | 'link') => (
    <Button variant={variant} onPress={onNew}>
      New profile
    </Button>
  );
  return (
    <PageHead
      title="Profiles"
      line={
        <>
          {before}
          <Highlighter size="step">{lit}</Highlighter>
          {after}
        </>
      }
      sentence={profileSentence(toCheck, profiles, filled)}
      picture={picture}
    >
      {toCheck > 0 ? (
        <HeadWays
          main={
            <Button variant="cta" onPress={onCheck}>
              Check the first one
            </Button>
          }
          others={make('link')}
        />
      ) : (
        <HeadWays main={make('cta')} />
      )}
    </PageHead>
  );
}
