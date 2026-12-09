import { z } from 'zod';

/** The biggest file fillfree keeps: no resume is near it, and a row this size still opens. */
export const KEPT_FILE_LIMIT = 20_000_000;

/** How long a file's bytes are once written as base64. */
const base64Length = (bytes: number) => 4 * Math.ceil(bytes / 3);

/**
 * A file fillfree keeps so it can attach it to an application (SPEC 4.7): the person's resume,
 * as they gave it. Its bytes are kept as base64 text, so a row is plain data like every other:
 * it goes into a backup and comes back from one unchanged (SPEC 4.13).
 */
export const KeptFile = z
  .object({
    id: z.string().min(1),
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative(),
    /** What the file is. */
    kind: z.literal('resume'),
    /** The profile it was read into: a resume a profile. */
    profileId: z.string().min(1),
    name: z.string().min(1).max(255),
    /** Its media type as the browser gave it, which may be empty. */
    type: z.string().max(255),
    size: z.number().int().nonnegative().max(KEPT_FILE_LIMIT),
    data: z.base64(),
  })
  .refine(({ size, data }) => data.length === base64Length(size), {
    error: "The file's bytes aren't the size it says.",
  });
export type KeptFile = z.infer<typeof KeptFile>;

/** Bytes as base64 text, a piece at a time: a whole file is too long for one call. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/** The bytes base64 text stands for. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
  return bytes;
}

/** A kept file as a file again, with its name and type, to attach to a form. */
export const asFile = ({ name, type, data }: KeptFile): File =>
  new File([fromBase64(data)], name, { type });
