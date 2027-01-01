import { Component, type ReactNode } from 'react';
import { logger } from '../lib/logger';
import { ErrorState } from '../ui/components/States';
import { ERRORS } from './errors';
import type { Shown } from './Failure';
import { Trouble } from './Trouble';

/*
 * A page whose own code fails (DESIGN.md section 6, "Trouble"): React takes the whole page away
 * where nothing catches it, so what's round it says so in its place, with the way to load it again.
 */

/** Whether the browser updated fillfree under the page, which then can't reach the rest of it. */
const isUpdated = () => {
  const { chrome } = globalThis as { chrome?: { runtime?: { id?: string } } };
  return chrome?.runtime !== undefined && chrome.runtime.id === undefined;
};

/** As each browser says a page's own code, loaded as it's opened, didn't come. */
const UNLOADED = /dynamically imported module|importing a module|loading chunk/iu;

interface Props extends Shown {
  children: ReactNode;
  /** What goes round what's said: a page's head, for the page to keep its name. */
  around?: (said: ReactNode) => ReactNode;
  /** Told as it fails, to end what it was showing: nothing goes on with no way to stop it. */
  onFail?: () => void;
  /** Whether fillfree was updated under the page; asked as it fails. */
  updated?: () => boolean;
}

export class Boundary extends Component<Props, { failed?: 'updated' | 'unloaded' | 'broke' }> {
  override state: { failed?: 'updated' | 'unloaded' | 'broke' } = {};

  static getDerivedStateFromError(error: unknown) {
    const words = error instanceof Error ? error.message : '';
    return { failed: UNLOADED.test(words) ? ('unloaded' as const) : ('broke' as const) };
  }

  override componentDidCatch(error: unknown) {
    logger.error('A page’s own code failed', error);
    this.props.onFail?.();
    if ((this.props.updated ?? isUpdated)()) this.setState({ failed: 'updated' });
  }

  override render() {
    const { children, around = (said) => said, step, site } = this.props;
    const { failed } = this.state;
    if (failed === undefined) return children;
    return around(
      failed === 'updated' ? (
        <ErrorState
          page
          title="fillfree was updated."
          action={{
            label: 'Reload',
            onPress: () => {
              location.reload();
            },
          }}
        >
          This page is from before it. Reload it to carry on.
        </ErrorState>
      ) : (
        <Trouble
          page
          again="Reload"
          error={failed === 'unloaded' ? ERRORS.pageUnloaded : ERRORS.pageBroke}
          step={step}
          {...(site === undefined ? {} : { site })}
        />
      ),
    );
  }
}
