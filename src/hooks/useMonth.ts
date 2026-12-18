import { useSearchParams } from "react-router-dom";
import { currentMonth, monthRange, type DateRange } from "../lib/dates";

const MONTH_RE = /^\d{4}-\d{2}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function useMonth() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("month");
  const month = raw && MONTH_RE.test(raw) ? raw : currentMonth();

  /** Picking a month drops any custom date range. */
  const setMonth = (next: string) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("month", next);
    nextParams.delete("from");
    nextParams.delete("to");
    setParams(nextParams, { replace: true });
  };

  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  const custom = fromRaw && toRaw && DAY_RE.test(fromRaw) && DAY_RE.test(toRaw) && fromRaw <= toRaw;
  /** Bookings date range: from/to in the URL, or else the whole selected month. */
  const range: DateRange = custom ? { from: fromRaw, to: toRaw } : monthRange(month);

  const setRange = (next: DateRange) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("from", next.from);
    nextParams.set("to", next.to);
    // Other pages follow the month the range ends in.
    nextParams.set("month", next.to.slice(0, 7));
    setParams(nextParams, { replace: true });
  };

  return { month, setMonth, range, setRange, params };
}

export function withMonth(path: string, month: string, extra?: Record<string, string>) {
  const search = new URLSearchParams();
  search.set("month", month);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) search.set(key, value);
  }
  return `${path}?${search.toString()}`;
}
