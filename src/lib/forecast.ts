import { round2 } from "./money";
import { addDays, addMonths, dayInMonth, daysBetween } from "./dates";
import { monthlyAmount, type DetectedContract } from "./contracts";
import type { Transaction } from "../types";

export interface UpcomingDebit {
  name: string;
  date: string;
  amount: number;
  kind: DetectedContract["kind"];
}

export interface Forecast {
  asOf: string;
  bankBalance: number | null;
  cashOnHand: number;
  nextSalaryDate: string | null;
  nextSalaryAmount: number;
  daysUntilSalary: number | null;
  remainingOutflows: number;
  remainingInflows: number;
  availableUntilSalary: number | null;
  forecastAtSalary: number | null;
  forecastTomorrow: number | null;
  forecastIn7Days: number | null;
  monthlyFixedCosts: number;
  upcoming: UpcomingDebit[];
}

const EARLY_PAY_DAYS = 10;

export function buildForecast(input: {
  transactions: Transaction[];
  contracts: DetectedContract[];
  bankBalance: number | null;
  cashOnHand: number;
  /** Last bank booking imported. Payments due after it are not in the balance yet. */
  bankAsOf?: string | null;
  asOf?: string;
}): Forecast {
  const asOf = input.asOf ?? new Date().toISOString().slice(0, 10);
  const salary = nextSalary(input.transactions, asOf);
  const active = input.contracts.filter((c) => c.status === "active" && c.typicalAmount !== 0);
  const debitContracts = active.filter((c) => c.typicalAmount < 0);
  const monthlyFixedCosts = round2(
    debitContracts.reduce((sum, c) => sum + monthlyAmount(c), 0),
  );

  const since = input.bankAsOf && input.bankAsOf < asOf ? input.bankAsOf : asOf;
  // Salary is counted on its own below, with its usual payday.
  const others = active.filter((c) => c.kind !== "salary");
  const upcoming = upcomingDebits(others, since, salary.date);
  const remainingOutflows = round2(
    upcoming.filter((u) => u.amount < 0).reduce((sum, u) => sum + Math.abs(u.amount), 0),
  );
  const extraInflows = round2(
    upcoming.filter((u) => u.amount > 0).reduce((sum, u) => sum + u.amount, 0),
  );
  const remainingInflows = extraInflows + (salary.date && salary.date > asOf ? salary.amount : 0);
  const availableUntilSalary =
    input.bankBalance == null ? null : round2(input.bankBalance - remainingOutflows + extraInflows);
  const forecastAtSalary =
    input.bankBalance == null ? null : round2((availableUntilSalary ?? 0) + (salary.date && salary.date > asOf ? salary.amount : 0));
  const weekHorizon = addDays(asOf, 7);
  const near = upcomingDebits(others, since, weekHorizon);
  if (salary.date && salary.date <= weekHorizon) {
    near.push({ name: "Salary", date: salary.date, amount: salary.amount, kind: "salary" });
  }

  return {
    asOf,
    bankBalance: input.bankBalance,
    cashOnHand: input.cashOnHand,
    nextSalaryDate: salary.date,
    nextSalaryAmount: salary.amount,
    daysUntilSalary: salary.date ? daysBetween(asOf, salary.date) : null,
    remainingOutflows,
    remainingInflows,
    availableUntilSalary,
    forecastAtSalary,
    forecastTomorrow: projectBalance(input.bankBalance, near, since, addDays(asOf, 1)),
    forecastIn7Days: projectBalance(input.bankBalance, near, since, weekHorizon),
    monthlyFixedCosts: Math.abs(monthlyFixedCosts),
    upcoming,
  };
}

function nextSalary(transactions: Transaction[], asOf: string): { date: string | null; amount: number } {
  const paid = transactions
    .filter((tx) => tx.categoryId === "salary" && tx.amount > 0)
    .sort((a, b) => b.valueDate.localeCompare(a.valueDate));
  if (!paid.length) return { date: null, amount: 0 };
  const recent = paid.slice(0, 6);
  const typicalDay = Math.round(median(recent.map((tx) => Number(tx.valueDate.slice(8, 10)))));
  const typicalAmount = median(recent.map((tx) => tx.amount));
  const thisMonth = asOf.slice(0, 7);
  let candidate = dayInMonth(thisMonth, typicalDay);
  // A salary paid a few days early (December, or before a weekend) already covers this payday.
  const lastPaid = recent.find((tx) => tx.amount >= typicalAmount / 2)?.valueDate ?? "";
  const alreadyPaid = lastPaid <= candidate && daysBetween(lastPaid, candidate) <= EARLY_PAY_DAYS;
  if (candidate <= asOf || alreadyPaid) candidate = dayInMonth(addMonths(thisMonth, 1), typicalDay);
  return { date: candidate, amount: round2(typicalAmount) };
}

function projectBalance(
  bank: number | null,
  bookings: UpcomingDebit[],
  since: string,
  until: string,
): number | null {
  if (bank == null) return null;
  const delta = bookings
    .filter((b) => b.date > since && b.date <= until)
    .reduce((sum, b) => sum + b.amount, 0);
  return round2(bank + delta);
}

function upcomingDebits(
  active: DetectedContract[],
  since: string,
  until: string | null,
): UpcomingDebit[] {
  const end = until ?? addMonths(since.slice(0, 7), 1) + "-28";
  const out: UpcomingDebit[] = [];
  for (const c of active) {
    const next = c.nextExpected;
    if (!next) continue;
    if (next > since && next <= end && c.lastDate < next) {
      out.push({
        name: c.name,
        date: next,
        amount: c.typicalAmount,
        kind: c.kind,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

