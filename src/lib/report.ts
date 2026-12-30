import { round2 } from "./money";
import { summarizeMonth } from "./summary";
import { compareCategories } from "../data/categories";
import type { Category, Transaction } from "../types";

export type SheetRowKind =
  | "section"
  | "expense"
  | "savings"
  | "income"
  | "untagged"
  | "total-expense"
  | "total-savings"
  | "total-income"
  | "grand";

export interface YearSheetRow {
  id: string;
  number: string;
  label: string;
  budget: number;
  months: number[];
  total: number;
  kind: SheetRowKind;
}

export interface YearSheet {
  year: number;
  monthKeys: string[];
  headers: string[];
  rows: YearSheetRow[];
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function buildYearSheet(
  year: number,
  transactions: Transaction[],
  categories: Category[],
): YearSheet {
  const monthKeys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const headers = MONTH_SHORT.map((name) => `${name}-${String(year).slice(2)}`);
  const summaries = monthKeys.map((month) => summarizeMonth(month, transactions, categories));

  const onSheet = categories.filter((c) => c.showInReport).sort(compareCategories);
  const expenses = onSheet.filter((c) => c.kind === "expense");
  const savings = onSheet.filter((c) => c.kind === "savings");
  const incomes = onSheet.filter((c) => c.kind === "income");

  const rows: YearSheetRow[] = [];
  let number = 0;
  const expenseRows = expenses.map((cat) => categoryRow(cat, ++number, "expense", summaries, (raw) => -raw));
  addUntagged(expenseRows, "untagged-out", summaries.map((s) => s.untaggedOut));
  const totalExpense = sumRows("total-expense", "total-expense", "Total expenses", expenseRows);
  rows.push(sectionRow("Expenses"), ...expenseRows, totalExpense);

  const savingsRows = savings.map((cat) => categoryRow(cat, ++number, "savings", summaries, (raw) => -raw));
  const totalSavings = sumRows("total-savings", "total-savings", "Total savings", savingsRows);
  if (savingsRows.length) rows.push(sectionRow("Savings"), ...savingsRows, totalSavings);

  const incomeRows = incomes.map((cat, i) => categoryRow(cat, i + 1, "income", summaries, (raw) => raw));
  addUntagged(incomeRows, "untagged-in", summaries.map((s) => s.untaggedIn));
  const totalIncome = sumRows("total-income", "total-income", "Total income", incomeRows);
  rows.push(sectionRow("Income"), ...incomeRows, totalIncome);

  rows.push({
    id: "grand",
    number: "",
    label: "Left over",
    budget: round2(totalIncome.budget - totalExpense.budget - totalSavings.budget),
    months: totalIncome.months.map((value, i) => round2(value - totalExpense.months[i] - totalSavings.months[i])),
    total: round2(totalIncome.total - totalExpense.total - totalSavings.total),
    kind: "grand",
  });

  return { year, monthKeys, headers, rows };
}

/** Months worth a column: booked so far, plus any other month with an amount. All twelve when there is nothing yet. */
export function shownMonths(sheet: YearSheet, firstMonth: string, currentMonth: string): number[] {
  const all = sheet.monthKeys.map((_, i) => i);
  const shown = all.filter(
    (i) =>
      (sheet.monthKeys[i] >= firstMonth && sheet.monthKeys[i] <= currentMonth) ||
      sheet.rows.some((row) => row.months[i] !== 0),
  );
  return shown.length ? shown : all;
}

/** A category without a budget or any booking this year only takes up space. */
export function isEmptyRow(row: YearSheetRow): boolean {
  const isCategory = row.kind === "expense" || row.kind === "savings" || row.kind === "income";
  return isCategory && row.budget === 0 && row.months.every((value) => value === 0);
}

/** Without these the totals would not match Home, which counts every booking. */
function addUntagged(rows: YearSheetRow[], id: string, months: number[]) {
  const total = round2(months.reduce((sum, value) => sum + value, 0));
  if (total > 0) rows.push({ id, number: "", label: "No category yet", budget: 0, months, total, kind: "untagged" });
}

function sectionRow(label: string): YearSheetRow {
  return { id: `section:${label}`, number: "", label, budget: 0, months: Array(12).fill(0), total: 0, kind: "section" };
}

export function yearSheetToCsv(sheet: YearSheet): string {
  const header = ["#", "Expenses/Month", "Budget", ...sheet.headers, "Total"];
  const lines = [header.join(",")];
  for (const row of sheet.rows) {
    if (row.kind === "section") {
      lines.push(["", csvCell(row.label)].join(","));
      continue;
    }
    const cells = [
      row.number,
      csvCell(row.label),
      csvMoney(row.budget),
      ...row.months.map(csvMoney),
      csvMoney(row.total),
    ];
    lines.push(cells.join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

function categoryRow(
  category: Category,
  number: number,
  kind: "expense" | "savings" | "income",
  summaries: { byCategory: Record<string, number> }[],
  sign: (raw: number) => number,
): YearSheetRow {
  const months = summaries.map((summary) => round2(sign(summary.byCategory[category.id] ?? 0)));
  return {
    id: category.id,
    number: String(number),
    label: category.name,
    budget: category.budget,
    months,
    total: round2(months.reduce((sum, value) => sum + value, 0)),
    kind,
  };
}

function sumRows(id: string, kind: SheetRowKind, label: string, rows: YearSheetRow[]): YearSheetRow {
  const months = Array.from({ length: 12 }, (_, i) =>
    round2(rows.reduce((sum, row) => sum + row.months[i], 0)),
  );
  return {
    id,
    number: "",
    label,
    budget: round2(rows.reduce((sum, row) => sum + row.budget, 0)),
    months,
    total: round2(months.reduce((sum, value) => sum + value, 0)),
    kind,
  };
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function csvMoney(value: number): string {
  return value.toFixed(2);
}

