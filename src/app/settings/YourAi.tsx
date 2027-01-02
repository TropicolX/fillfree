import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { pastedKey } from '../../ai/change-key';
import { canChangeModel, type OfferedModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { PROVIDERS } from '../../ai/providers';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { Button } from '../../ui/components/Button';
import { DrawnCheck } from '../../ui/components/DrawnCheck';
import { NeedsInternet } from '../../ui/components/Offline';
import { useGlide } from '../../ui/components/Glide';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { keptWhole } from '../../ui/components/Whole';
import { OWN_BUTTON } from '../ai-sign-in/own-button';
import type { Ending, WayIn } from '../ai-sign-in/way-in';
import { ChangeKey, type KeyChange } from './ChangeKey';
import { ChangeModel, type ModelChange } from './ChangeModel';
import { connectionName, connectionNameInSentence } from './connection-name';
import { failureWords } from './failure-words';
import { removalWords } from './removal-words';
import { outcomeOf, RowOutcome, type Outcome } from './RowOutcome';
import { SettingsSection } from './SettingsSection';
import { SignedOutRow } from './SignedOutRow';
import { SignInRow } from './SignInRow';
import styles from './your-ai.module.css';

interface Shown {
  all: readonly Connection[];
  /** The one fillfree uses: the person's choice, or else the first, of the ones it can. */
  inUse: string | undefined;
  /** The ones it can't use, as their key or their sign-in isn't here. */
  signedOut: ReadonlySet<string>;
}

/** What the person's connections say of themselves, all signed out: "Yours is signed out, …" */
const allSignedOut = (count: number): string =>
  `${count === 1 ? 'Yours is' : 'Yours are'} signed out, so it asks you instead.`;

/** What the section shows: nothing yet, what's connected, or that it couldn't be read. */
type Loaded = Shown | 'failed' | undefined;

/**
 * How a connection's test went: under way, answered after `ms`, or failed, said in words; or that
 * its key or its model has been changed, or it's connected again, which its try has just proved.
 */
type Tested =
  | { status: 'testing' }
  | { status: 'changed'; words: string }
  | { status: 'answered'; ms: number }
  | { status: 'failed'; failed: Outcome };

/** "It answered in under a second.", "It answered in 1.2 seconds." */
export const answeredIn = (ms: number): string =>
  ms < 1000
    ? 'It answered in under a second.'
    : `It answered in ${(ms / 1000).toFixed(1)} seconds.`;

/**
 * How long a test may take before it's called unanswered: a minute, since a local model that's
 * just starting can take most of one to load before it answers.
 */
const TEST_LIMIT_MS = 60_000;

/**
 * Settings' "Your AI" (SPEC 4.1: every provider in 2.3 can be tested, switched and removed): every
 * AI connected, by name and model, the one fillfree uses marked "In use", "Use this one" on the
 * others, which switches at once, "Test it" on each, which asks it one small question and says
 * how it went, "Change model", which lists its provider's models and keeps the one chosen once it
 * answers, "Change key" where a key was pasted, which tries a new one before it replaces the old,
 * and "Remove" (for the ChatGPT plan, "Sign out"), which asks first. One whose key or sign-in isn't
 * here says it's signed out, and has the way back in place of all that: signing in again, from its
 * row, or its key pasted again. With none connected, it says what still works. "Connect another
 * AI" opens setup's AI step.
 */
export function YourAi({
  connections,
  test,
  remove,
  models,
  change,
  changeKey,
  signInTo,
  onConnect,
  limit = TEST_LIMIT_MS,
}: ModelChange &
  KeyChange & {
    connections: Pick<Connections, 'list' | 'connected' | 'default' | 'makeDefault' | 'save'>;
    /** Asks the connection one small question; resolves once it has answered. */
    test: (connection: Connection, signal: AbortSignal) => Promise<void>;
    /**
     * Removes the connection and what was kept for it; for the ChatGPT plan, signs out at OpenAI
     * first. `confirmed` is false when OpenAI didn't confirm the sign-out.
     */
    remove: (connection: Connection) => Promise<{ confirmed: boolean }>;
    /** Signs in again to one that's signed in to on its company's page. */
    signInTo: (connection: Connection) => WayIn;
    /** Opens setup's AI step, which leads back here. */
    onConnect: () => void;
    /** How long a test may take, in milliseconds; shorter in tests. */
    limit?: number;
  }) {
  const id = useId();
  const [loaded, setLoaded] = useState<Loaded>();
  const shown = typeof loaded === 'object' ? loaded : undefined;
  const [said, setSaid] = useState('');
  const [tested, setTested] = useState<Readonly<Record<string, Tested>>>({});
  // The one "Use this one" couldn't switch to: said under its row, with its code.
  const [unswitched, setUnswitched] = useState<string>();
  // A test still under way when the page goes, or when its connection is removed, is stopped.
  const running = useRef(new Map<AbortController, string>());
  useEffect(() => {
    const all = running.current;
    return () => {
      for (const controller of all.keys()) controller.abort();
    };
  }, []);
  const load = useCallback(
    () =>
      Promise.all([connections.list(), connections.connected(), connections.default()]).then(
        ([all, connected, chosen]): Shown => {
          const here = new Set(connected.map(({ id }) => id));
          const signedOut = all.map(({ id }) => id).filter((id) => !here.has(id));
          return { all, inUse: chosen?.id, signedOut: new Set(signedOut) };
        },
      ),
    [connections],
  );
  useEffect(() => {
    let open = true;
    // A failed read isn't an empty list: saying "No AI connected" would send someone who has one
    // to connect it again.
    load().then(
      (found) => {
        if (open) setLoaded(found);
      },
      () => {
        if (open) setLoaded('failed');
      },
    );
    return () => {
      open = false;
    };
  }, [load]);
  // The button pressed is gone once its row has changed, as "Use this one" is, so the row's name
  // takes focus.
  const names = useRef(new Map<string, HTMLElement>());
  const focusOn = useRef<string>(undefined);
  useEffect(() => {
    if (focusOn.current === undefined) return;
    names.current.get(focusOn.current)?.focus();
    focusOn.current = undefined;
  }, [shown]);
  /** Before a row is another: the keyboard stays on it, unless it's somewhere else by now. */
  const keepFocusOn = useCallback((id: string) => {
    const row = names.current.get(id)?.closest('li');
    if (row?.contains(document.activeElement) === true) focusOn.current = id;
  }, []);
  const check = async (connection: Connection) => {
    const name = connectionName(connection);
    const controller = new AbortController();
    running.current.set(controller, connection.id);
    setTested((all) => ({ ...all, [connection.id]: { status: 'testing' } }));
    const started = performance.now();
    // An AI that takes the request and never answers would leave it testing for good.
    const late = AbortSignal.timeout(limit);
    try {
      await test(connection, AbortSignal.any([controller.signal, late]));
      const ms = performance.now() - started;
      setTested((all) => ({ ...all, [connection.id]: { status: 'answered', ms } }));
      setSaid(`${name}: ${answeredIn(ms)}`);
    } catch (error) {
      if (controller.signal.aborted) return;
      const failed = failureWords(error, connection, late.aborted, 'row');
      setTested((all) => ({ ...all, [connection.id]: { status: 'failed', failed } }));
      setSaid(`${name}: ${failed.words}`);
      // The test may be what found its session over, and its row says so from here on.
      const found = await load().catch(() => undefined);
      if (found?.signedOut.has(connection.id) !== true) return;
      keepFocusOn(connection.id);
      setLoaded(found);
    } finally {
      running.current.delete(controller);
    }
  };
  // The one "Remove" asks about: kept while its dialog closes, so its words don't change under it.
  const [asked, setAsked] = useState<Connection>();
  const [asking, setAsking] = useState(false);
  const [removal, setRemoval] = useState<'ready' | 'removing' | 'failed'>('ready');
  // What's said in view after a sign-out OpenAI didn't confirm.
  const [unconfirmed, setUnconfirmed] = useState(false);
  // Its row is gone once it's removed, so the section's title takes focus.
  const title = useRef<HTMLHeadingElement>(null);
  const focusTitle = useRef(false);
  useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    title.current?.focus();
  }, [shown]);
  const ask = (connection: Connection) => {
    setAsked(connection);
    setRemoval('ready');
    setAsking(true);
  };
  const confirm = async () => {
    if (asked === undefined || shown === undefined || removal === 'removing') return;
    const gone = asked;
    const rest = shown.all.filter(({ id }) => id !== gone.id);
    const next = rest.find(({ id }) => !shown.signedOut.has(id));
    setRemoval('removing');
    let confirmed: boolean;
    try {
      ({ confirmed } = await remove(gone));
    } catch {
      setRemoval('failed');
      return;
    }
    for (const [controller, id] of running.current) if (id === gone.id) controller.abort();
    setAsking(false);
    setRemoval('ready');
    setUnconfirmed(!confirmed);
    // What's in use may have changed with it, so a switch that failed before is no longer news.
    setUnswitched(undefined);
    setTested(({ [gone.id]: _, ...others }) => others);
    const wasInUse = gone.id === shown.inUse;
    // Heard as it's seen: "signed out" alone would say more than fillfree knows.
    const signedOut = confirmed ? 'Signed out of ChatGPT.' : ERRORS.signOutUnconfirmed.words;
    const went =
      gone.kind === 'chatgpt' && !shown.signedOut.has(gone.id)
        ? signedOut
        : `${connectionName(gone)} is removed.`;
    setSaid(
      wasInUse && next !== undefined
        ? `${went} fillfree uses ${connectionNameInSentence(next)} now.`
        : went,
    );
    focusTitle.current = true;
    // Removed, whether or not the list reads back: taken out of what's shown if not.
    const found = await load().catch(() => undefined);
    setLoaded(found ?? { ...shown, all: rest, inUse: wasInUse ? next?.id : shown.inUse });
  };
  const words = asked === undefined || shown === undefined ? undefined : removalWords(asked, shown);
  // With none of theirs working, one signed-out row leads: one whose button is its company's own
  // where there is one, as that's always solid, or else the first.
  const leads =
    shown !== undefined && shown.inUse === undefined
      ? (shown.all.find(({ kind }) => OWN_BUTTON[kind] !== undefined) ?? shown.all[0])
      : undefined;

  useGlide();
  // The one "Change model" is open for: kept while its dialog closes, as `asked` is.
  const [changing, setChanging] = useState<Connection>();
  const [listing, setListing] = useState<Promise<OfferedModel[]>>();
  const [choosing, setChoosing] = useState(false);
  // And the one "Change key" is open for.
  const [keying, setKeying] = useState<Connection>();
  const [isKeyMissing, setKeyMissing] = useState(false);
  const [pasting, setPasting] = useState(false);
  const paste = (connection: Connection, isMissing: boolean) => {
    setKeying(connection);
    setKeyMissing(isMissing);
    setPasting(true);
  };
  /** What's connected, read again; on a failed read, `otherwise` says what to show instead. */
  const refresh = async (otherwise: (before: Shown) => Shown = (before) => before) => {
    const found = await load().catch(() => undefined);
    setLoaded((before) => found ?? (typeof before === 'object' ? otherwise(before) : before));
  };

  /**
   * A signed-out one is back: its row says so in place of what a test said of it before, and, where
   * no model could answer yet, as when a plan's usage is used up, why not (`why`).
   */
  const back = (connection: Connection, why?: Ending) => {
    const { id } = connection;
    setTested((all) => ({
      ...all,
      [id]:
        why === undefined
          ? { status: 'changed', words: 'Connected again.' }
          : { status: 'failed', failed: outcomeOf(why) },
    }));
    const again = `${connectionName(connection)} is connected again.`;
    setSaid(why === undefined ? again : `${again} ${why.title} ${why.body}`);
    void refresh((before) => ({
      all: before.all.map((each) => (each.id === id ? connection : each)),
      inUse: before.inUse ?? id,
      signedOut: new Set([...before.signedOut].filter((each) => each !== id)),
    }));
  };

  /** A key or a model is changed: its row says so, in place of what a test said of the one before. */
  const isChanged = (connection: Connection, words: string) => {
    setTested((all) => ({ ...all, [connection.id]: { status: 'changed', words } }));
    setSaid(`${connectionName(connection)}: ${words}`);
  };

  /**
   * A sign-in ended without connecting. They may be signed in all the same, as where the network
   * went just after: then the row is one that works, and says why under it.
   */
  const unanswered = async ({ id }: Connection, why: Ending) => {
    const found = await load().catch(() => undefined);
    if (found === undefined || found.signedOut.has(id)) return;
    setTested((all) => ({ ...all, [id]: { status: 'failed', failed: outcomeOf(why) } }));
    keepFocusOn(id);
    setLoaded(found);
  };

  const use = async (connection: Connection) => {
    setUnswitched(undefined);
    try {
      await connections.makeDefault(connection.id);
    } catch {
      setSaid('');
      setUnswitched(connection.id);
      return;
    }
    // Saved, so it's in use whether or not the list reads back: marked from what was chosen if not.
    setSaid(`fillfree uses ${connectionNameInSentence(connection)} now.`);
    const found = await load().catch(() => undefined);
    focusOn.current = connection.id;
    setLoaded(
      (before) =>
        found ?? (typeof before === 'object' ? { ...before, inUse: connection.id } : before),
    );
  };

  return (
    <SettingsSection
      id={`${id}-title`}
      title="Your AI"
      heading={title}
      lead={
        <>
          fillfree uses one AI for what only words can answer, like what you’re looking for in your
          next role.
          {/* Its place is kept while the list is read, so nothing under it moves as it comes. */}
          {loaded !== 'failed' && shown?.all.length !== 0 && (
            <span className={styles['toDo']} data-unread={shown === undefined || undefined}>
              {' '}
              {shown !== undefined && shown.signedOut.size === shown.all.length
                ? allSignedOut(shown.all.length)
                : 'Check that it works, or choose another.'}
            </span>
          )}
        </>
      }
    >
      {loaded === 'failed' && <Trouble error={ERRORS.aiRead} step="settings" />}
      {shown !== undefined &&
        (shown.all.length === 0 ? (
          <>
            <p className={styles['none']}>
              No AI connected. fillfree still fills everything it knows and asks you the rest.
            </p>
            <div className={styles['more']}>
              <Button variant="primary" onPress={onConnect}>
                Connect an AI
              </Button>
            </div>
          </>
        ) : (
          <>
            <ul className={styles['list']}>
              {shown.all.map((connection) => {
                const nameId = `${id}-${connection.id}`;
                const nameRef = (element: HTMLElement | null) => {
                  if (element === null) names.current.delete(connection.id);
                  else names.current.set(connection.id, element);
                };
                if (shown.signedOut.has(connection.id)) {
                  const isNext = connection === leads;
                  const onRemove = () => {
                    ask(connection);
                  };
                  const row = { connection, nameId, nameRef, onRemove };
                  return pastedKey(connection) === 'never' ? (
                    <SignInRow
                      key={connection.id}
                      {...row}
                      isNext={isNext}
                      signInTo={signInTo}
                      connections={connections}
                      say={setSaid}
                      onConnected={(made, why) => {
                        keepFocusOn(made.connection.id);
                        back(made.connection, why);
                      }}
                      onEnded={(why) => void unanswered(connection, why)}
                      onElsewhere={onConnect}
                    />
                  ) : (
                    <SignedOutRow
                      key={connection.id}
                      {...row}
                      says="Paste its key again and fillfree can use it."
                    >
                      <Button
                        variant={isNext ? 'primary' : 'secondary'}
                        aria-describedby={nameId}
                        onPress={() => {
                          paste(connection, true);
                        }}
                      >
                        Paste its key
                      </Button>
                    </SignedOutRow>
                  );
                }
                const result = tested[connection.id];
                return (
                  <li
                    key={connection.id}
                    data-glide
                    data-opens
                    data-fades-out
                    className={styles['row']}
                  >
                    <span className={styles['what']}>
                      <span id={nameId} tabIndex={-1} className={styles['name']} ref={nameRef}>
                        {connectionName(connection)}
                      </span>
                      <span className={styles['model']}>
                        The model {connection.model}
                        {/* Beside what it changes, where a third link in the row's middle left
                            the model's name too little room for one line. A space before it, so
                            the row's words read apart when they're copied or read out. */}
                        {canChangeModel(connection) && ' '}
                        {canChangeModel(connection) && (
                          <span className={styles['change']}>
                            <Button
                              variant="link"
                              aria-label="Change model"
                              aria-describedby={nameId}
                              onPress={() => {
                                // Asked for here, in the press: it may ask the browser for the
                                // provider's site, which it can only do while this is handled.
                                const asked = models(connection);
                                // The dialog says how it went; this only keeps a failure that
                                // lands before the dialog is listening from going unheard.
                                asked.catch(() => undefined);
                                setChanging(connection);
                                setListing(asked);
                                setChoosing(true);
                              }}
                            >
                              Change
                            </Button>
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={styles['test']}>
                      <NeedsInternet where={!PROVIDERS[connection.kind].local}>
                        <Button
                          variant="link"
                          aria-describedby={nameId}
                          isPending={result?.status === 'testing'}
                          working="Testing"
                          onPress={() => void check(connection)}
                        >
                          Test it
                        </Button>
                      </NeedsInternet>
                    </span>
                    {pastedKey(connection) !== 'never' && (
                      <span className={styles['key']}>
                        <Button
                          variant="link"
                          aria-describedby={nameId}
                          onPress={() => {
                            paste(connection, false);
                          }}
                        >
                          Change key
                        </Button>
                      </span>
                    )}
                    <span className={styles['remove']}>
                      <Button
                        variant="link"
                        aria-describedby={nameId}
                        onPress={() => {
                          ask(connection);
                        }}
                      >
                        {connection.kind === 'chatgpt' ? 'Sign out' : 'Remove'}
                      </Button>
                    </span>
                    <span className={styles['choice']}>
                      {connection.id === shown.inUse ? (
                        <span className={styles['inUse']}>
                          <span className={styles['check']} aria-hidden="true">
                            <svg viewBox="0 0 24 24">
                              <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                          </span>
                          In use
                        </span>
                      ) : (
                        <Button
                          variant="secondary"
                          aria-describedby={nameId}
                          onPress={() => void use(connection)}
                        >
                          Use this one
                        </Button>
                      )}
                    </span>
                    {/* Under the row, across it, so an error's words have the room to be read. */}
                    {result?.status === 'failed' && <RowOutcome outcome={result.failed} />}
                    {result?.status === 'changed' && (
                      <div className={styles['result']} data-status="changed">
                        <span className={styles['tick']}>
                          <DrawnCheck />
                        </span>
                        {result.words}
                      </div>
                    )}
                    {result?.status === 'answered' && (
                      <div className={styles['result']} data-status="answered">
                        {answeredIn(result.ms)}
                      </div>
                    )}
                    {unswitched === connection.id && (
                      <div className={styles['result']} data-status="failed">
                        <Failure
                          error={ERRORS.aiSwitched}
                          step="settings"
                          className={styles['resultWords']}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div data-glide data-fades-out className={styles['more']}>
              <Button variant="link" onPress={onConnect}>
                Connect another AI
              </Button>
            </div>
          </>
        ))}
      {/* Said aloud with what's in use now, so in view only, with its code under it. */}
      {unconfirmed && (
        <div className={styles['unconfirmed']}>
          <p className={styles['none']}>{ERRORS.signOutUnconfirmed.words}</p>
          <ErrorCode error={ERRORS.signOutUnconfirmed} step="settings" />
        </div>
      )}
      <p role="status" className={styles['spoken']}>
        {said}
      </p>
      <ChangeModel
        connection={changing}
        listing={listing}
        isOpen={choosing}
        models={models}
        change={change}
        limit={limit}
        onClose={() => {
          setChoosing(false);
          // A try that answered as the dialog closed has changed it all the same.
          void refresh();
        }}
        onChanged={(changed, model) => {
          setChoosing(false);
          isChanged(changed, `Changed. ${model.name} works.`);
          void refresh((before) => ({
            ...before,
            all: before.all.map((each) => (each.id === changed.id ? changed : each)),
          }));
        }}
      />
      <ChangeKey
        connection={keying}
        isMissing={isKeyMissing}
        isOpen={pasting}
        changeKey={changeKey}
        limit={limit}
        onClose={() => {
          setPasting(false);
        }}
        onChanged={(changed, kept) => {
          setPasting(false);
          if (isKeyMissing) {
            focusOn.current = changed.id;
            back(changed);
            return;
          }
          isChanged(
            changed,
            kept ? 'Changed. The new key works.' : 'Changed. It works without a key.',
          );
        }}
      />
      {/* Asked before anything goes: a key can't be brought back, nor a sign-out undone. */}
      <Dialog
        title={words?.title ?? ''}
        isOpen={asking}
        onOpenChange={(open) => {
          if (!open && removal !== 'removing') setAsking(false);
        }}
      >
        {asked !== undefined && words !== undefined && (
          <>
            <p className={styles['which']}>
              <span className={styles['name']}>{connectionName(asked)}</span>
              <span className={styles['model']}>The model {asked.model}</span>
            </p>
            <p>{keptWhole(words.body)}</p>
            {words.after !== '' && <p>{words.after}</p>}
            {removal === 'failed' && (
              <Failure error={words.failed} step="settings" className={styles['failed']} />
            )}
            <OverlayActions>
              <Button
                variant="primary"
                isPending={removal === 'removing'}
                working={words.doing}
                onPress={() => void confirm()}
              >
                {words.action}
              </Button>
              <Button
                variant="link"
                onPress={() => {
                  if (removal !== 'removing') setAsking(false);
                }}
              >
                Cancel
              </Button>
            </OverlayActions>
          </>
        )}
      </Dialog>
    </SettingsSection>
  );
}
