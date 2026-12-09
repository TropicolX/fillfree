import type { AppDb } from '../storage/db';
import { KEPT_FILE_LIMIT, KeptFile, toBase64 } from './kept-file';

/**
 * The files fillfree keeps to attach to applications (SPEC 4.7). That's one resume a
 * profile: the file the person gave, kept as it was, in a table of its own so nothing else that
 * reads a profile has to load it.
 */
export class FilesRepository {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    private readonly db: AppDb,
    {
      now = Date.now,
      newId = () => crypto.randomUUID(),
    }: { now?: () => number; newId?: () => string } = {},
  ) {
    this.now = now;
    this.newId = newId;
  }

  /**
   * Keeps a profile's resume, in place of the one kept for it before. A file past the limit
   * isn't kept, and whatever was kept before stays: nothing, so the caller can say so.
   */
  async keepResume(profileId: string, file: File): Promise<KeptFile | undefined> {
    if (file.size > KEPT_FILE_LIMIT) return undefined;
    const at = this.now();
    const kept = KeptFile.parse({
      id: this.newId(),
      createdAt: at,
      updatedAt: at,
      kind: 'resume',
      profileId,
      name: file.name.slice(0, 255) || 'resume',
      type: file.type.slice(0, 255),
      size: file.size,
      data: toBase64(new Uint8Array(await file.arrayBuffer())),
    });
    const { files } = this.db;
    await this.db.transaction('rw', files, async () => {
      await files.where({ profileId }).delete();
      await files.add(kept);
    });
    return kept;
  }

  /** The resume kept for a profile, if one is. */
  resumeOf(profileId: string): Promise<KeptFile | undefined> {
    return this.db.files.where({ profileId }).first();
  }
}
