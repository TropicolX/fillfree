import { useEffect, useRef, useState } from 'react';

/** What a resume can be: what the file chooser offers, and what a drop is checked against. */
export const ACCEPTED = [
  'application/pdf',
  '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.docx',
];

/**
 * Keeps a file dragged anywhere over the page from opening in the tab, says it can be dropped,
 * and hands over the first file dropped (SPEC 4.1: the whole page is a drop target), while
 * `takes`.
 */
export function useWholePageDrop(onFile: (file: File) => void, takes = true): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(onFile);
  useEffect(() => {
    latest.current = onFile;
  }, [onFile]);
  useEffect(() => {
    if (!takes) return undefined;
    // What the file is over now. Not a count of what it has come in and out of: one taken off the
    // page under it, as the page changes for the file, is never said to be left.
    let over: EventTarget | null = null;
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      over = event.target;
      setDragging(true);
    };
    const hover = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const leave = (event: DragEvent) => {
      // Going from one part to the next, the next is come into before the last is left.
      if (!carriesFiles(event) || event.target !== over) return;
      over = null;
      setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      over = null;
      setDragging(false);
      const file = event.dataTransfer?.files[0];
      if (file) latest.current(file);
    };
    addEventListener('dragenter', enter);
    addEventListener('dragover', hover);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragover', hover);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
      setDragging(false);
    };
  }, [takes]);
  return dragging;
}
