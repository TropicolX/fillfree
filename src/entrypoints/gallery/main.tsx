import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { InUiLanguage } from '../../ui/InUiLanguage';
import { Highlighter, Lockup, PanelLogo } from '../../ui/components/Brand';
import { BrandFields } from '../../ui/components/BrandFields';
import { Button } from '../../ui/components/Button';
import { ChatGptButton } from '../../ui/components/ChatGptButton';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Checkbox, Radio, RadioGroup, Switch } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { ComboBox } from '../../ui/components/ComboBox';
import { Select } from '../../ui/components/Select';
import { ActivityLog } from '../../ui/components/ActivityLog';
import { Notice, OneForYou } from '../../ui/components/OneForYou';
import { FitScore, Progress, Steps } from '../../ui/components/Progress';
import { Menu, MenuTrigger, Tooltip, TooltipTrigger } from '../../ui/components/Menu';
import { Dialog, DialogTrigger, OverlayActions, Sheet } from '../../ui/components/Overlay';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { Pills } from '../../ui/components/Pills';
import { Segmented, Tabs } from '../../ui/components/Tabs';
import { showToast, Toasts } from '../../ui/components/Toast';
import { Saved } from '../../ui/components/Saved';
import { EmptyState, ErrorState, NothingFound, Refused } from '../../ui/components/States';
import { Waiting } from '../../ui/components/Waiting';
import { applyTheme } from '../../ui/theme';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import styles from './gallery.module.css';
import { SidePanelSample } from './SidePanelSample';

/**
 * Every component in one place, for screenshots and end-to-end tests: `gallery.html?theme=dark` shows
 * the dark theme. Not linked from anywhere in the product.
 */
const CITIES = [
  { id: 'lagos', label: 'Lagos' },
  { id: 'london', label: 'London' },
  { id: 'berlin', label: 'Berlin' },
  { id: 'toronto', label: 'Toronto' },
  { id: 'new-york', label: 'New York' },
  { id: 'remote', label: 'Remote' },
];

/** A start date's choices, as "answer once" offers them. */
const STARTS = [
  { id: 'now', words: 'Right away' },
  { id: 'two-weeks', words: 'In two weeks' },
  { id: 'month', words: 'In a month' },
  { id: 'date', words: 'Pick a date' },
];

/** Each kind of button as it works, then says it's done: a press starts it. */
function Works() {
  const [at, setAt] = useState<'ready' | 'working' | 'done'>('ready');
  useEffect(() => {
    if (at === 'ready') return undefined;
    const timer = setTimeout(
      () => {
        setAt(at === 'working' ? 'done' : 'ready');
      },
      at === 'working' ? 2_000 : 1_500,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [at]);
  const how = {
    isPending: at === 'working',
    working: 'Saving',
    isDone: at === 'done',
    done: 'Saved',
    onPress: () => {
      setAt('working');
    },
  };
  return (
    <div className={styles['row']}>
      <Button variant="primary" {...how}>
        Keep this story
      </Button>
      <Button variant="secondary" {...how}>
        Keep this answer
      </Button>
      <Button variant="link" {...how}>
        Keep it for later
      </Button>
    </div>
  );
}

function Gallery() {
  const [pressed, setPressed] = useState('nothing yet');
  const [start, setStart] = useState<string>();
  const [segment, setSegment] = useState('system');
  const press = (name: string) => () => {
    setPressed(name);
  };
  return (
    <main className={styles['gallery']}>
      <h1 className={styles['title']}>Components</h1>

      <section className={styles['panel']} aria-labelledby="panel-buttons">
        <h2 id="panel-buttons" className={styles['heading']}>
          In a panel
        </h2>
        <div className={styles['header']}>
          <PanelLogo />
          <Button variant="stop" onPress={press('stop')}>
            Stop
          </Button>
        </div>
        <div className={styles['row']}>
          <Button variant="secondary" onPress={press('secondary')}>
            Edit answer
          </Button>
          <Button variant="secondary" isDisabled>
            Nothing to undo
          </Button>
          <Button variant="link" onPress={press('link')}>
            Skip for now
          </Button>
        </div>
        <div className={styles['row']}>
          <ChatGptButton onPress={press('Continue with ChatGPT')} />
        </div>
        <div className={styles['footer']}>
          <Button variant="primary" onPress={press('primary')}>
            Review before submit
          </Button>
          <Button variant="primary" isDisabled>
            Submitting
          </Button>
        </div>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-fields">
        <h2 id="panel-fields" className={styles['heading']}>
          Fields
        </h2>
        <Field
          label="Email"
          help="Only ever used on application forms."
          placeholder="you@example.com"
        />
        <Field
          label="Phone"
          defaultValue="020 7946 0958 ext"
          error="Use only digits, spaces and a plus sign."
        />
        <Field label="Employer" defaultValue="Parcel" isDisabled />
        <Field
          label="Full name"
          help="As it appears on your passport."
          validationBehavior="aria"
          validate={(value) =>
            // An empty field is isRequired's job; this checks what was typed.
            value.trim() === '' || value.trim().includes(' ') ? null : 'Add your family name too.'
          }
        />
        <Field label="Why Parcel?" multiline placeholder="A few lines in your own words" />
        <Select
          label="Notice period"
          help="The form’s own choices, in its own words."
          options={[
            { id: 'now', label: 'Immediately' },
            { id: '2w', label: '2 weeks' },
            { id: '1m', label: '1 month' },
            { id: '2m', label: '2 months or more' },
          ]}
        />
        <ComboBox
          label="City"
          placeholder="Start typing"
          help="Type a few letters to find it."
          options={CITIES}
        />
        <ComboBox
          label="School"
          placeholder="Start typing"
          error="Pick your school from the list, or choose “Other”."
          options={[
            { id: 'unilag', label: 'University of Lagos' },
            { id: 'ucl', label: 'University College London' },
            { id: 'other', label: 'Other' },
          ]}
        />
        <Select
          label="Years of experience"
          options={[
            'Less than 1',
            ...Array.from({ length: 10 }, (_, year) => String(year + 1)),
            'More than 10',
          ].map((years) => ({ id: years, label: years }))}
        />
        <Select
          label="How did you hear about this job?"
          error="Pick one, so the form can go on."
          options={[
            { id: 'board', label: 'A job board' },
            { id: 'referral', label: 'A referral' },
            { id: 'other', label: 'Somewhere else' },
          ]}
        />
        <div className={styles['choices']}>
          <Checkbox defaultSelected>Save this answer for next time</Checkbox>
          <Checkbox isDisabled>Use my saved cover letter</Checkbox>
        </div>
        <RadioGroup
          label="Will you now or in the future require visa sponsorship?"
          defaultValue="no"
        >
          <Radio value="yes">Yes</Radio>
          <Radio value="no">No</Radio>
        </RadioGroup>
        <div className={styles['choices']}>
          <Switch>Submit without asking me</Switch>
          <Switch isDisabled>Submit on LinkedIn</Switch>
        </div>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-progress">
        <h2 id="panel-progress" className={styles['heading']}>
          Progress
        </h2>
        <FitScore score={82} strong />
        <FitScore score={54} strong={false} />
        <FitScore score={91} strong size="row" />
        <FitScore score={38} strong={false} size="row" />
        <Progress
          headline="Halfway there."
          detail="3 of 5 questions answered."
          segments={['done', 'done', 'current', 'upcoming']}
        />
        <Steps
          steps={[
            { label: 'Contact details', state: 'done' },
            { label: 'Resume & cover letter', state: 'done' },
            { label: 'Questions', state: 'current' },
            { label: 'Review', state: 'upcoming' },
          ]}
        />
      </section>

      <section className={styles['panel']} aria-labelledby="panel-card-log">
        <h2 id="panel-card-log" className={styles['heading']}>
          Card and log
        </h2>
        <OneForYou
          question="Are you legally authorized to work in the United Kingdom?"
          answers={['Yes', 'No']}
          onAnswer={(answer) => {
            setPressed(`answer ${answer}`);
          }}
        />
        <OneForYou
          question="Will you now or in the future require sponsorship for employment visa status? See careers.example.com/visa-sponsorship-policy"
          answers={[
            'Yes, I will require sponsorship',
            'No, I will not require sponsorship',
            'I prefer not to say',
          ]}
          onAnswer={(answer) => {
            setPressed(`answer ${answer}`);
          }}
        />
        <Notice title="Before you use a free key">
          Google may use what you send on its free tier to improve its products, and human reviewers
          may read it. Your resume is personal, so if that matters to you, use a paid key or another
          option.
        </Notice>
        <ActivityLog
          entries={[
            {
              id: 'email',
              icon: 'done',
              text: 'Filled your email',
              detail: '“alexandra.konstantinopoulou@example.com”',
              time: '14:02',
            },
            { id: 'resume', icon: 'attached', text: 'Attached resume.pdf', time: '14:03' },
            { id: 'why', icon: 'writing', text: 'Writing “why Parcel?”', time: 'Now' },
          ]}
        />
      </section>

      <section className={styles['cards']} aria-labelledby="canvas-connect">
        <h2 id="canvas-connect" className={styles['heading']}>
          Connect cards
        </h2>
        <div className={styles['cardGrid']}>
          <ConnectCard
            title="Your ChatGPT plan"
            question={['Paying for', 'ChatGPT?']}
            line="Use the Plus or Pro plan you already have."
            note="What you send counts toward your plan’s limits."
            action={
              <Button variant="secondary" onPress={press('connect your plan')}>
                Connect your plan
              </Button>
            }
          />
          <ConnectCard
            title="A free Gemini key"
            line="Free from Google. You copy a key from Google’s site."
            action={
              <Button variant="secondary" onPress={press('set it up')}>
                Set it up
              </Button>
            }
          />
          <ConnectCard
            title="Free AI with OpenRouter"
            line="Free models with a free OpenRouter account. No card needed."
            look="connected"
            inUse="using its free models"
            note="Free models may keep what you send."
          />
          <ConnectCard
            title="Chrome’s built-in AI"
            look="unavailable"
            line="This computer can’t run it. fillfree checked for you."
          />
          <ConnectCard
            title="No AI for now"
            line="fillfree still fills everything it knows and asks you the rest."
            action={
              <Button variant="secondary" onPress={press('go on without ai')}>
                Go on without AI
              </Button>
            }
          />
          <ConnectCard
            title="More ways"
            line="A model on this computer, or your own key."
            look="quiet"
            action={
              <Button variant="secondary" onPress={press('choose one')}>
                Choose one
              </Button>
            }
          />
        </div>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-states">
        <h2 id="panel-states" className={styles['heading']}>
          States
        </h2>
        <EmptyState
          title={
            <>
              nothing saved <Highlighter size="title">yet.</Highlighter>
            </>
          }
          action={{ label: 'browse jobs', onPress: press('browse jobs') }}
        >
          save a job from the feed or from any job page, and it shows up here.
        </EmptyState>
        <ErrorState
          title="Couldn’t load the feed."
          action={{ label: 'Try again', onPress: press('try again') }}
        >
          Greenhouse didn’t answer. Check your connection, then try again.
        </ErrorState>
        <Refused title="You didn’t allow kelpline.example.">
          fillfree hasn’t read it. To look there, try again and say yes when your browser asks.
        </Refused>
        <NothingFound
          title="No jobs match this search."
          action={{ label: 'Clear the search', onPress: press('clear the search') }}
        >
          Try fewer words, or fewer filters.
        </NothingFound>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-waits">
        <h2 id="panel-waits" className={styles['heading']}>
          Waits
        </h2>
        <Works />
        <Waiting>Reading the next question</Waiting>
        <p>
          Their name is kept <Saved lands={false} />
        </p>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-loading">
        <h2 id="panel-loading" className={styles['heading']}>
          Loading
        </h2>
        <Loading label="Loading the job">
          <div className={styles['jobHeading']}>
            <div className={styles['jobHeadingText']}>
              <Skeleton type="label" width="short" />
              <Skeleton type="title" width="long" />
              <Skeleton type="small" width="medium" />
            </div>
            <Skeleton type="badge" />
          </div>
        </Loading>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-overlays">
        <h2 id="panel-overlays" className={styles['heading']}>
          Dialogs and sheets
        </h2>
        <div className={styles['row']}>
          <DialogTrigger>
            <Button variant="secondary">Save an answer</Button>
            <Dialog title="Save this answer?">
              {({ close }) => (
                <>
                  <p>
                    fillfree will use it the next time a form asks whether you need sponsorship.
                  </p>
                  <OverlayActions>
                    <Button variant="primary" onPress={close}>
                      Save answer
                    </Button>
                    <Button variant="link" onPress={close}>
                      Not now
                    </Button>
                  </OverlayActions>
                </>
              )}
            </Dialog>
          </DialogTrigger>
          <DialogTrigger>
            <Button variant="secondary">Review the answers</Button>
            <Sheet title="Before you submit">
              {({ close }) => (
                <>
                  <p>
                    fillfree filled 14 fields and left 2 for you. Nothing is sent until you press
                    submit on the form.
                  </p>
                  <OverlayActions>
                    <Button variant="primary" onPress={close}>
                      Looks right
                    </Button>
                  </OverlayActions>
                </>
              )}
            </Sheet>
          </DialogTrigger>
        </div>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-menus">
        <h2 id="panel-menus" className={styles['heading']}>
          Menus and tooltips
        </h2>
        <div className={styles['row']}>
          <MenuTrigger>
            <Button variant="secondary">Job actions</Button>
            <Menu
              label="Job actions"
              items={[
                { id: 'save', label: 'Save the job' },
                { id: 'open', label: 'Open the posting' },
                { id: 'hide', label: 'Hide jobs like this' },
              ]}
              onAction={(id) => {
                setPressed(`menu ${id}`);
              }}
            />
          </MenuTrigger>
          <TooltipTrigger delay={300}>
            <Button variant="secondary" onPress={press('copy answer')}>
              Copy answer
            </Button>
            <Tooltip>Copies it, to paste into the form yourself.</Tooltip>
          </TooltipTrigger>
        </div>
      </section>

      <section className={styles['panel']} aria-labelledby="panel-toasts">
        <h2 id="panel-toasts" className={styles['heading']}>
          Toasts
        </h2>
        <div className={styles['row']}>
          <Button
            variant="secondary"
            onPress={() => {
              showToast({ text: 'Job saved.' });
            }}
          >
            Save this job
          </Button>
          <Button
            variant="secondary"
            onPress={() => {
              showToast({ text: 'Note deleted.', undo: press('undo') });
            }}
          >
            Delete the note
          </Button>
        </div>
        <Toasts />
      </section>

      <section className={styles['panel']} aria-labelledby="panel-tabs">
        <h2 id="panel-tabs" className={styles['heading']}>
          Tabs and segments
        </h2>
        <Tabs
          label="Your profile"
          tabs={[
            { id: 'details', title: 'Details', content: <p>Name, email, phone and links.</p> },
            {
              id: 'answers',
              title: 'Answers',
              content: <p>12 saved answers, 4 of them sensitive.</p>,
            },
            { id: 'history', title: 'History', content: <p>38 applications since March.</p> },
          ]}
        />
        <Segmented
          label="Theme"
          options={[
            { id: 'light', title: 'Light' },
            { id: 'dark', title: 'Dark' },
            { id: 'system', title: 'System' },
          ]}
          value={segment}
          onChange={(id) => {
            setSegment(id);
            setPressed(`segment ${id}`);
          }}
        />
      </section>

      <section className={styles['panel']} aria-labelledby="panel-pills">
        <h2 id="panel-pills" className={styles['heading']}>
          Pill answers
        </h2>
        <p id="pills-question">When could you start?</p>
        <Pills
          labelledBy="pills-question"
          choices={STARTS}
          picked={start}
          onPick={(id) => {
            setStart(id);
            setPressed(`pill ${id}`);
          }}
        />
      </section>

      <section className={styles['brand']} data-surface="brand" aria-labelledby="brand-buttons">
        <h2 id="brand-buttons" className={styles['heading']}>
          On the brand ground
        </h2>
        <Lockup />
        <p className={styles['hero']}>
          job form <Highlighter>again.</Highlighter>
        </p>
        <div className={styles['row']}>
          <Button variant="cta" onPress={press('cta')}>
            start applying
          </Button>
        </div>
      </section>

      <section
        className={`${styles['brand'] ?? ''} ${styles['stage'] ?? ''}`}
        data-surface="brand"
        aria-labelledby="brand-moments"
      >
        <BrandFields />
        <h2 id="brand-moments" className={styles['heading']}>
          Moments
        </h2>
        <p className={styles['hero']}>
          job form <Highlighter sweepAt={2}>again.</Highlighter>
        </p>
        <div className={styles['row']}>
          <Button variant="link" onPress={press('brand link')}>
            restore a backup
          </Button>
        </div>
      </section>

      <p className={styles['status']} role="status">
        pressed: {pressed}
      </p>
    </main>
  );
}

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
applyTheme(document.documentElement, theme);
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <InUiLanguage>
        {params.get('view') === 'panel' ? <SidePanelSample /> : <Gallery />}
      </InUiLanguage>
    </StrictMode>,
  );
}
