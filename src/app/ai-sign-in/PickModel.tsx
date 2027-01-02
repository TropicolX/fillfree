import { useId, useState } from 'react';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import { MODEL_FIRST } from '../onboarding/connect-first';
import styles from './followed.module.css';
import type { Choosing } from './use-way-in';

/** The models a key or a server has, and the one they want, under the step that waits for it. */
export function PickModel({ models, before, pick }: Choosing) {
  const [chosen, setChosen] = useState(before?.id ?? null);
  // Pressed with none picked: said under the list till one is.
  const [early, setEarly] = useState(false);
  const list = useId();
  return (
    <div className={styles['pick']}>
      <Select
        id={list}
        label="Model"
        options={models.map(({ id, name: label }) => ({ id, label }))}
        value={chosen}
        onChange={(selected) => {
          setChosen(typeof selected === 'string' ? selected : null);
          setEarly(false);
        }}
        help="fillfree uses it for everything. You can change it later in settings."
        {...(early ? { error: MODEL_FIRST } : {})}
      />
      <Button
        variant="primary"
        onPress={() => {
          const model = models.find(({ id }) => id === chosen);
          if (model !== undefined) {
            pick(model);
            return;
          }
          setEarly(true);
          document.getElementById(list)?.focus();
        }}
      >
        Use this model
      </Button>
    </div>
  );
}
