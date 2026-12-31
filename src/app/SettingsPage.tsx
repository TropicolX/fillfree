import { useState, useSyncExternalStore, type ReactNode } from 'react';
import type { PageServices } from './pages';
import { reportAddress } from '../report/report';
import { ButtonLink } from '../ui/components/Button';
import { Toasts } from '../ui/components/Toast';
import { Whole } from '../ui/components/Whole';
import { Highlighter } from '../ui/components/Brand';
import { GlideScope } from '../ui/components/Glide';
import moment from '../ui/components/moment.module.css';
import { PageBody, PageHead } from './PageHead';
import { AnonymousTotals } from './settings/AnonymousTotals';
import { Appearance } from './settings/Appearance';
import { ApplyingForYou } from './settings/ApplyingForYou';
import { SETTINGS_PARTS, settingsPartOf, useOpen, useQuery, type SettingsPart } from './router';
import { CalendarsSetting } from './settings/Calendars';
import { HowYouWrite } from './settings/HowYouWrite';
import { JobFeed } from './settings/JobFeed';
import { MicrophoneSetting } from './settings/MicrophoneSetting';
import { PartTiles } from './settings/PartTiles';
import { QuestionsNotAsked } from './settings/QuestionsNotAsked';
import { Reminders } from './settings/Reminders';
import { SavedScope } from './settings/Saved';
import settings from './settings/settings-page.module.css';
import { SavedAnswersSetting } from './settings/SavedAnswersSetting';
import { SettingsSection } from './settings/SettingsSection';
import { JobBoardSetting } from './settings/JobBoardSetting';
import type { Standing } from './settings/standing';
import { Sites } from './settings/Sites';
import { Usage } from './settings/Usage';
import { YourAi } from './settings/YourAi';
import { YourData } from './settings/YourData';
import styles from './shell.module.css';

/**
 * What leaves the computer, under a line that says their things stay on it: what the AI reads, and
 * the totals fillfree sends itself, while they're on. Its place is held until that's read, as a
 * second line that came late would move the page.
 */
function WhatLeaves({ totals }: Pick<Standing, 'totals'>) {
  const on = useSyncExternalStore(totals.subscribe, totals.value);
  return (
    <>
      Your AI reads only what each task needs.{' '}
      {on !== false && (
        <span className={settings['counts']} data-unread={on === undefined || undefined}>
          Once a day fillfree sends counts, never your name or words.
        </span>
      )}
    </>
  );
}

/**
 * Which way the part shown came in: from the right where its tile is after the last one's, and from
 * the left where it's before. The part the page opened on didn't come from anywhere.
 */
function useWay(part: SettingsPart): 'onward' | 'back' | undefined {
  const [at, setAt] = useState<{ part: SettingsPart; way?: 'onward' | 'back' }>({ part });
  if (at.part !== part) {
    const after = SETTINGS_PARTS.indexOf(part) > SETTINGS_PARTS.indexOf(at.part);
    setAt({ part, way: after ? 'onward' : 'back' });
  }
  return at.way;
}

/**
 * Settings, in five parts, one shown at a time, each at an address of its own (DESIGN 7, "Settings in
 * parts"): the person's AI and what fillfree asked of it; how far it goes when it applies, their
 * saved answers, the kinds of question it leaves to them and how it writes as them; the feed, the
 * reminders of their next steps and the calendars interviews are read from; the sites it may use,
 * the microphone, their data and the anonymous totals it sends; and appearance, a way to report a
 * problem, and last a line on fillfree itself: its version, its licence and the third-party
 * notices, both of which ship in the build. A tile for each part says how it stands now.
 * On a list's band (DESIGN 7, "A thing's head"): no number and no ways, its line what holds for
 * all of it, and its sentence what does leave it.
 */
export function SettingsPage({
  connections,
  test,
  remove,
  modelChange,
  keyChange,
  signInTo,
  connectAi,
  usage,
  data,
  agent,
  notAsked,
  savedAnswers,
  voice,
  feed,
  employers,
  reminders,
  totals,
  calendars,
  startupJobs,
  sites,
  microphone,
  standing,
  opensAt,
  version,
}: PageServices) {
  // Opened at a section from elsewhere in the dashboard: the Interviews page's "add a calendar",
  // the empty Jobs page's "Change them".
  const focus = new URLSearchParams(useQuery()).get('focus');
  const part = settingsPartOf(useOpen());
  const way = useWay(part);
  const ai = useSyncExternalStore(standing.ai.subscribe, standing.ai.value);
  const sections: Readonly<Record<SettingsPart, ReactNode>> = {
    ai: (
      <>
        <YourAi
          connections={connections}
          test={test}
          remove={remove}
          {...modelChange}
          {...keyChange}
          signInTo={signInTo}
          onConnect={connectAi}
        />
        <Usage usage={usage} connections={connections} />
      </>
    ),
    applying: (
      <>
        <ApplyingForYou {...agent} />
        <SavedAnswersSetting {...savedAnswers} />
        <QuestionsNotAsked {...notAsked} />
        <HowYouWrite {...voice} />
      </>
    ),
    jobs: (
      <>
        {feed.jobBoard !== undefined && (
          <JobBoardSetting
            board={feed.jobBoard}
            startupJobs={startupJobs}
            opened={focus === 'startup-jobs'}
          />
        )}
        <JobFeed {...employers} opened={focus === 'feed'} />
        <Reminders {...reminders} />
        <CalendarsSetting {...calendars} opened={focus === 'calendars'} />
      </>
    ),
    privacy: (
      <>
        <Sites sites={sites} connections={connections} />
        <MicrophoneSetting microphone={microphone} opened={opensAt === 'microphone'} />
        <YourData {...data} isAiSignedOut={ai?.is === 'signed-out'} />
        <AnonymousTotals {...totals} />
      </>
    ),
    look: (
      <>
        <Appearance />
        <SettingsSection
          id="settings-report"
          title="Report a problem"
          lead="Something not working? Tell the person who makes fillfree."
        >
          <ButtonLink variant="secondary" href={reportAddress('', { step: 'settings' })}>
            Report a problem
          </ButtonLink>
        </SettingsSection>
        <p data-glide className={styles['about']}>
          fillfree {version}, free software under the{' '}
          <a href="/LICENSE.txt" target="_blank" rel="noreferrer">
            <Whole>AGPL-3.0-or-later</Whole>
          </a>
          . Source code at{' '}
          <a href="https://github.com/TropicolX/fillfree" target="_blank" rel="noreferrer">
            github.com/TropicolX/fillfree
          </a>
          .{' '}
          <a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
            <Whole>Third-party</Whole> notices
          </a>
          .
        </p>
      </>
    ),
  };
  return (
    <>
      <PageHead
        title="Settings"
        line={
          <>
            your things stay on this <Highlighter size="step">computer.</Highlighter>
          </>
        }
        sentence={<WhatLeaves totals={standing.totals} />}
        band
      />
      <PageBody>
        <SavedScope>
          <div className={settings['settings']}>
            <PartTiles shown={part} standing={standing} />
            {/* A row that comes or goes, a list shown whole, a limit that opens under its choice:
                  what's under it moves to its new place (DESIGN 5.4). Nothing moves till a press on
                  this page, so the sections reading what they show don't, and a part of its own
                  starts afresh: nothing of the last one is there to move from. It comes in whole,
                  from its tile's side of the last one's, as the panel's steps do. */}
            <div key={part} className={way === undefined ? undefined : moment[way]}>
              <GlideScope pace="slow" ready>
                <div className={settings['sections']}>{sections[part]}</div>
              </GlideScope>
            </div>
          </div>
          <Toasts />
        </SavedScope>
      </PageBody>
    </>
  );
}
