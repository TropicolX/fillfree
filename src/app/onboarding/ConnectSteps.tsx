import { useId, useState } from 'react';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import { ErrorState } from '../../ui/components/States';
import { ErrorCode } from '../../errors/Failure';
import { capitalized } from '../../lib/text';
import { MODEL_FIRST } from './connect-first';
import type { ConnectFlow } from './connect-flow';
import styles from './onboarding.module.css';

/** The step every connect screen ends with: choose a model, then test and connect. */
export function ChooseModel({
  flow,
  name,
  onConnect,
}: {
  flow: ConnectFlow;
  name: string;
  onConnect: () => void;
}) {
  // "Test and connect" pressed with no model picked: said under the list till one is.
  const [early, setEarly] = useState(false);
  if (early && flow.model !== null) setEarly(false);
  const list = useId();
  return (
    <>
      <Select
        id={list}
        label="Model"
        options={flow.models.map(({ id, name: label }) => ({ id, label }))}
        value={flow.model}
        onChange={(selected) => {
          flow.setModel(typeof selected === 'string' ? selected : null);
        }}
        help="fillfree uses it for everything. You can change it later in settings."
        {...(early ? { error: MODEL_FIRST } : {})}
        isDisabled={flow.busy}
      />
      <div className={styles['actions']}>
        <Button
          variant="primary"
          onPress={() => {
            if (flow.model !== null) {
              onConnect();
              return;
            }
            setEarly(true);
            document.getElementById(list)?.focus();
          }}
          isDisabled={flow.busy}
        >
          {flow.phase === 'testing' ? `Trying ${name}` : 'Test and connect'}
        </Button>
      </div>
    </>
  );
}

/** What a connect screen shows once the connection works. */
export function Connected({
  flow,
  name,
  where,
  onDone,
  detail,
}: {
  flow: ConnectFlow;
  name: string;
  /** Whose models they are: "your OpenAI account", "Ollama on this computer". */
  where: string;
  onDone: () => void;
  /** What to say instead, where there's no model to change. */
  detail?: string;
}) {
  return (
    <>
      <h1 className={styles['title']}>{capitalized(name)} is connected.</h1>
      <p className={styles['lead']}>
        {detail ??
          `fillfree will use ${flow.chosen?.name ?? flow.model ?? 'it'} on ${where}. You can change the model in settings whenever you like.`}
      </p>
      <div className={styles['actions']}>
        <Button variant="primary" onPress={onDone}>
          Continue
        </Button>
      </div>
    </>
  );
}

/** The last failure, below the form. */
export function Problem({ flow }: { flow: ConnectFlow }) {
  const { problem } = flow;
  if (problem === undefined) return null;
  const { code } = problem;
  return (
    <ErrorState
      title={problem.title}
      {...(code === undefined ? {} : { code: <ErrorCode error={{ code }} step="ai" /> })}
    >
      {problem.body}
    </ErrorState>
  );
}
