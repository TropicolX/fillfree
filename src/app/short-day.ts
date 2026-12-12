/** A day as a list says it: "4 Dec", with the year where it isn't this one ("4 Dec 2025"). */
export function shortDay(at: number, now: number, locale?: string): string {
  const then = new Date(at);
  const thisYear = then.getFullYear() === new Date(now).getFullYear();
  return then.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
}
