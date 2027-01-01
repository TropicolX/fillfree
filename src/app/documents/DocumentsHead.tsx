import { Highlighter } from '../../ui/components/Brand';
import { BrandSheet } from '../../ui/components/BrandSheet';
import { Button } from '../../ui/components/Button';
import { HeadWays, PageHead } from '../PageHead';
import { NO_PROFILE, NOTHING_SET, pageWords } from './head-words';
import type { FileKind } from './resume-words';
import { type Downloadable, useDownloads } from './use-downloads';

/*
 * The Documents page's head (DESIGN 7, "The Documents head"): how many pages the resume shown runs
 * to, as it's set in the template chosen, and "Download PDF" as the white pill, with "Download
 * Word" after "or". With no profile it's the page's empty state, its pill "Add your resume"; with a
 * profile that has nothing to set, its pill opens the profile.
 */

/** The resume as it's set, and its files. */
export interface HeadSet {
  /** How many pages it runs to. */
  pages: number;
  /** What it is and how it's set. */
  sentence: string;
  /** The files being made, each button pending until its own is. */
  making: ReadonlySet<FileKind>;
  /** Those just saved, for as long as their buttons say so. */
  made: ReadonlySet<FileKind>;
  /** Makes and saves a file. */
  onDownload: (kind: FileKind) => void;
}

export function DocumentsHead({
  shown,
  onStart,
}: {
  /**
   * While it's read and set, where it can't be, with no profile, with nothing to set, or as set.
   */
  shown: 'loading' | 'unread' | 'none' | 'blank' | HeadSet;
  /**
   * The empty state's pill: setup's resume step with no profile, the profile on the Profiles page
   * with nothing to set.
   */
  onStart?: () => void;
}) {
  const picture = <BrandSheet />;
  if (shown === 'loading') return <PageHead title="Documents" counting band />;
  // It can't be read or set: the body says so.
  if (shown === 'unread') return <PageHead title="Documents" band />;
  if (shown === 'none' || shown === 'blank') {
    const none = shown === 'none';
    return (
      <PageHead
        title="Documents"
        line={
          <>
            {none ? 'no resume' : 'nothing to show'} <Highlighter size="step">yet.</Highlighter>
          </>
        }
        sentence={none ? NO_PROFILE : NOTHING_SET}
        picture={picture}
      >
        <HeadWays
          main={
            <Button variant="cta" onPress={onStart}>
              {none ? 'Add your resume' : 'Open your profile'}
            </Button>
          }
        />
      </PageHead>
    );
  }

  const { pages, sentence, making, made, onDownload } = shown;
  return (
    <PageHead
      title="Documents"
      line={
        <>
          <Highlighter size="step">{pageWords(pages)}</Highlighter> to send.
        </>
      }
      sentence={sentence}
      band
    >
      <DownloadWays making={making} made={made} onDownload={onDownload} />
    </PageHead>
  );
}

/**
 * A document's ways in its head: "Download PDF" as the white pill, and "Download Word" after
 * "or", each pending while its own file is made.
 */
export function DownloadWays({
  making,
  made,
  onDownload,
}: Pick<HeadSet, 'making' | 'made' | 'onDownload'>) {
  const saying = (kind: FileKind) => ({
    isPending: making.has(kind),
    working: 'Making it',
    isDone: made.has(kind),
    done: 'Downloaded',
  });
  return (
    <HeadWays
      main={
        <Button
          variant="cta"
          {...saying('pdf')}
          onPress={() => {
            onDownload('pdf');
          }}
        >
          Download PDF
        </Button>
      }
      others={
        <Button
          variant="link"
          {...saying('docx')}
          onPress={() => {
            onDownload('docx');
          }}
        >
          Download Word
        </Button>
      }
    />
  );
}

/** A job's document's PDF and Word file, as its head's ways, each made when it's pressed. */
export function FileWays({ file }: { file: Downloadable }) {
  const { making, made, download } = useDownloads(file);
  return <DownloadWays making={making} made={made} onDownload={(kind) => void download(kind)} />;
}
