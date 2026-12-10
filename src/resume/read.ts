import { ResumeError, type ResumeLine } from './text';

const PDF = new TextEncoder().encode('%PDF-');

/** Whether `bytes` begin a PDF: its header can sit anywhere in the first kilobyte. */
function isPdf(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 1024);
  return head.some((_, at) => PDF.every((byte, i) => head[at + i] === byte));
}

/**
 * A resume file's lines, in reading order (SPEC 4.2), read on this device: a PDF or a Word file,
 * told apart by their first bytes rather than the name. pdf.js loads only when a PDF arrives.
 */
export async function readResume(file: Blob): Promise<ResumeLine[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPdf(bytes)) return (await import('./pdf')).readPdf(bytes);
  // A zip, as every .docx is.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return (await import('./docx')).readDocx(bytes);
  throw new ResumeError('unsupported', {
    words: 'fillfree reads a PDF or a Word (.docx) file. Save your resume as one, then try again.',
  });
}
