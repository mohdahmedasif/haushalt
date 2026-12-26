export function parseGermanDate(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (!m) return raw.trim();
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  const month = m[2].padStart(2, "0");
  const day = m[1].padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

export function formatDay(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** "12 Nov", with the year when it isn't this year. */
export function formatDayShort(isoDate: string): string {
  if (!isoDate) return "";
  return Number(isoDate.slice(0, 4)) === new Date().getFullYear() ? formatDayMonth(isoDate) : formatDay(isoDate);
}

function formatDayMonth(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Latest YYYY-MM that has at least one booking (by value/booking date). */
export function latestBookedMonth(
  transactions: { month?: string; valueDate?: string; bookingDate?: string }[],
): string | null {
  let latest = "";
  for (const tx of transactions) {
    const month = (tx.month || tx.valueDate || tx.bookingDate || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month) && month > latest) latest = month;
  }
  return latest || null;
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    out.push(cursor);
    cursor = addMonths(cursor, 1);
    if (out.length > 120) break;
  }
  return out;
}

export function spreadMonthsFor(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addMonths(start, i));
}

/** A span of days, both ends included (YYYY-MM-DD). */
export interface DateRange {
  from: string;
  to: string;
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

export function monthRange(month: string): DateRange {
  return { from: monthStart(month), to: monthEnd(month) };
}

/** Whole calendar months from the first to the last day, or null when the range cuts into a month. */
export function wholeMonths(range: DateRange): { from: string; to: string } | null {
  const fromMonth = range.from.slice(0, 7);
  const toMonth = range.to.slice(0, 7);
  if (range.from !== monthStart(fromMonth) || range.to !== monthEnd(toMonth)) return null;
  return { from: fromMonth, to: toMonth };
}

/** "December 2026", "Sep – Dec 2026" or "03 Nov – 15 Dec 2026". */
export function formatRange(range: DateRange): string {
  const months = wholeMonths(range);
  if (months && months.from === months.to) return formatMonth(months.from);
  if (months) {
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const short = (m: string) => names[Number(m.slice(5, 7)) - 1];
    const sameYear = months.from.slice(0, 4) === months.to.slice(0, 4);
    return sameYear
      ? `${short(months.from)} – ${short(months.to)} ${months.to.slice(0, 4)}`
      : `${short(months.from)} ${months.from.slice(0, 4)} – ${short(months.to)} ${months.to.slice(0, 4)}`;
  }
  return range.from.slice(0, 4) === range.to.slice(0, 4)
    ? `${formatDayMonth(range.from)} – ${formatDay(range.to)}`
    : `${formatDay(range.from)} – ${formatDay(range.to)}`;
}

/** Days from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** That day of the month, or the month's last day when it is shorter. */
export function dayInMonth(month: string, day: number): string {
  const last = monthEnd(month);
  return day < Number(last.slice(8)) ? `${month}-${String(day).padStart(2, "0")}` : last;
}

/** The same day some months later: 31 Jan plus one month is 28 Feb. */
export function sameDayLater(isoDate: string, months: number): string {
  return dayInMonth(addMonths(isoDate.slice(0, 7), months), Number(isoDate.slice(8, 10)));
}

/** First month with a booking, so totals don't count months from before the books began. */
export function firstBookedMonth(transactions: { month: string; source: string }[]): string | null {
  let first = "";
  for (const { month, source } of transactions) {
    if (source !== "old" && month && (!first || month < first)) first = month;
  }
  return first || null;
}
