import { createContext } from 'react';
import type { OpenedFor } from './opened-for';

/**
 * Opens the side panel beside the page a press leads to, where fillfree fills the job's form, so
 * nobody has to open it from the toolbar too; told the job, the panel can name it while its page
 * loads. Called straight from the press: once the new tab is there, the browser no longer counts it
 * as the person's, and opens no panel.
 */
export const PanelBeside = createContext<(job: OpenedFor) => void>(() => undefined);
