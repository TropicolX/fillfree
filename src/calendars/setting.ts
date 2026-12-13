import { z } from 'zod';

/** A calendar as settings keep it: never its address, which the secret store keeps. */
export const CalendarSetting = z.object({
  id: z.string().min(1).max(100),
  /** Its site, "calendar.google.com". */
  site: z.string().min(1).max(253),
  /** Its row's words for it: its site and its address's end. */
  shown: z.string().min(1).max(600),
  addedAt: z.number().int().nonnegative(),
  readAt: z.number().int().nonnegative().optional(),
});
export type CalendarSetting = z.infer<typeof CalendarSetting>;

/** The most calendars kept. */
export const MOST_CALENDARS = 5;
