import type { BankRepository } from '../../bank/repository';
import { logger } from '../../lib/logger';
import type { RecordAtPage } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';

/**
 * Notes an application on each bank entry its answers came from, as one that used it (SPEC 4.14).
 * One deleted meanwhile has nothing to note it on, and the rest are still noted.
 */
export async function noteUses(
  entries: Iterable<string>,
  applicationId: string,
  bank: Pick<BankRepository, 'recordUse'>,
): Promise<void> {
  for (const id of entries) {
    await bank.recordUse(id, applicationId).catch((error: unknown) => {
      logger.warn('Run: an entry’s use in an application wasn’t kept', error);
    });
  }
}

/**
 * What the side panel's run gives to have its uses noted: each bank entry an answer code put in
 * came from (`filledFrom`), noted once its record is kept, as a run that keeps none has no
 * application to name.
 */
export function notedOnKeep(
  records: Pick<RecordsRepository, 'keep'>,
  bank: Pick<BankRepository, 'recordUse'>,
) {
  const used = new Set<string>();
  return {
    filledFrom: ({ entryId }: { entryId: string }) => {
      used.add(entryId);
      return Promise.resolve();
    },
    keepRecord: async (input: RecordAtPage) => {
      const record = await records.keep(input);
      await noteUses(used, record.id, bank);
      return record;
    },
  };
}
