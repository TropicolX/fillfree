import { useRef } from 'react';
import type { PageServices } from './pages';
import { reportAddress } from '../report/report';
import { ButtonLink } from '../ui/components/Button';
import { Segmented } from '../ui/components/Tabs';
import { Toasts } from '../ui/components/Toast';
import { Whole } from '../ui/components/Whole';
import type { ThemePreference } from '../ui/theme';
import { Highlighter } from '../ui/components/Brand';
import { PageBody, PageHead } from './PageHead';
import { AnonymousTotals } from './settings/AnonymousTotals';
import { ApplyingForYou } from './settings/ApplyingForYou';
import { useQuery } from './router';
import { CalendarsSetting } from './settings/Calendars';
import { HowYouWrite } from './settings/HowYouWrite';
import { JobFeed } from './settings/JobFeed';
import { MicrophoneSetting } from './settings/MicrophoneSetting';
import { QuestionsNotAsked } from './settings/QuestionsNotAsked';
import { Reminders } from './settings/Reminders';
import { SectionIndex } from './settings/SectionIndex';
import settings from './settings/settings-page.module.css';
import { SavedAnswersSetting } from './settings/SavedAnswersSetting';
import { Sites } from './settings/Sites';
import { Usage } from './settings/Usage';
import { YourAi } from './settings/YourAi';
import { YourData } from './settings/YourData';
import styles from './shell.module.css';
import { useTheme } from './theme';

const THEMES: readonly { id: ThemePreference; title: string }[] = [
  { id: 'light', title: 'Light' },
  { id: 'dark', title: 'Dark' },
  { id: 'system', title: 'System' },
];

/**
 * Settings: the person's AI, what fillfree asked of it, how far it goes when it applies, their
 * saved answers, the kinds of question it leaves to them, how it writes as them, the feed, the
 * reminders of their next steps, the calendars interviews are read from, the sites it may use,
 * appearance, their data, the anonymous totals it sends, a way to report a problem, and last a
 * line on fillfree itself: its version, its licence and the third-party notices, both of which
 * ship in the build. "On this page" names the sections, over them or, on a wide window, beside.
 * On a list's band (DESIGN 7, "A thing's head"): no number and no ways, its line what holds for
 * all of it, and its sentence what the AI reads.
 */
export function SettingsPage({
  connections,
  test,
  remove,
  modelChange,
  keyChange,
  connectAi,
  usage,
  data,
  agent,
  notAsked,
  savedAnswers,
  voice,
  employers,
  reminders,
  totals,
  calendars,
  sites,
  microphone,
  opensAt,
  version,
}: PageServices) {
  const { preference, choose } = useTheme();
  // Opened at a section from elsewhere in the dashboard: the Interviews page's "add a calendar",
  // the empty Jobs page's "Change them".
  const focus = new URLSearchParams(useQuery()).get('focus');
  const sections = useRef<HTMLDivElement>(null);
  return (
    <>
      <PageHead
        title="Settings"
        line={
          <>
            your things stay on this <Highlighter size="step">computer.</Highlighter>
          </>
        }
        sentence="Your AI reads only what each task needs."
        band
      />
      <PageBody>
        <div className={settings['settings']}>
          <SectionIndex of={sections} />
          <div
            ref={sections}
            className={`${styles['sections'] ?? ''} ${settings['sections'] ?? ''}`}
          >
            <YourAi
              connections={connections}
              test={test}
              remove={remove}
              {...modelChange}
              {...keyChange}
              onConnect={connectAi}
            />
            <Usage usage={usage} connections={connections} />
            <ApplyingForYou {...agent} />
            <SavedAnswersSetting {...savedAnswers} />
            <QuestionsNotAsked {...notAsked} />
            <HowYouWrite {...voice} />
            <JobFeed {...employers} opened={focus === 'feed'} />
            <Reminders {...reminders} />
            <CalendarsSetting {...calendars} opened={focus === 'calendars'} />
            <Sites sites={sites} connections={connections} />
            <MicrophoneSetting microphone={microphone} opened={opensAt === 'microphone'} />
            <section className={styles['section']} aria-labelledby="settings-appearance">
              <h2 id="settings-appearance" className={styles['sectionTitle']}>
                Appearance
              </h2>
              <p className={styles['sectionText']}>
                Light, dark, or whatever your computer is set to.
              </p>
              <Segmented
                label="Theme"
                options={THEMES}
                value={preference}
                onChange={(id) => {
                  const theme = THEMES.find((option) => option.id === id);
                  if (theme) choose(theme.id);
                }}
              />
            </section>
            <YourData {...data} />
            <AnonymousTotals {...totals} />
            <section className={styles['section']} aria-labelledby="settings-report">
              <h2 id="settings-report" className={styles['sectionTitle']}>
                Report a problem
              </h2>
              <p className={styles['sectionText']}>
                Something not working? Tell the person who makes fillfree.
              </p>
              <ButtonLink variant="secondary" href={reportAddress('', { step: 'settings' })}>
                Report a problem
              </ButtonLink>
            </section>
            <p className={styles['about']}>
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
            <Toasts />
          </div>
        </div>
      </PageBody>
    </>
  );
}
