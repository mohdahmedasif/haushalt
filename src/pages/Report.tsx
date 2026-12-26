import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { withMonth } from "../hooks/useMonth";
import { Button, Flex, InputNumber } from "antd";
import { DownloadOutlined } from "@ant-design/icons";
import { formatEur, formatSheetNumber } from "../lib/money";
import { currentMonth, firstBookedMonth } from "../lib/dates";
import { buildYearSheet, yearSheetToCsv, type YearSheetRow } from "../lib/report";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import type { Category, Transaction } from "../types";

export function ReportPage({
  year,
  onYearChange,
  transactions,
  categories,
}: {
  year: number;
  onYearChange: (year: number) => void;
  transactions: Transaction[];
  categories: Category[];
}) {
  const sheet = useMemo(
    () => buildYearSheet(year, transactions, categories),
    [year, transactions, categories],
  );
  const currentKey = currentMonth();
  // Budgets are per month, so a year total is over only against the months booked so far.
  const firstMonth = firstBookedMonth(transactions) ?? currentKey;
  const monthsSoFar = sheet.monthKeys.filter((key) => key >= firstMonth && key <= currentKey).length;
  const totalSavings = sheet.rows.find((r) => r.kind === "total-savings");
  const totalExpense = sheet.rows.find((r) => r.kind === "total-expense");
  const totalIncome = sheet.rows.find((r) => r.kind === "total-income");
  const grand = sheet.rows.find((r) => r.kind === "grand");

  function downloadCsv() {
    const blob = new Blob([yearSheetToCsv(sheet)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Haushalt year ${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageHeader
        title={`Year ${year}`}
        extra={
          <Flex gap={8}>
            <Button onClick={() => onYearChange(year - 1)} aria-label="Year before">‹</Button>
            <InputNumber min={2020} max={2100} value={year} onChange={(v) => onYearChange(Number(v || year))} />
            <Button onClick={() => onYearChange(year + 1)} aria-label="Year after">›</Button>
            <Button icon={<DownloadOutlined />} onClick={downloadCsv}>
              Download CSV
            </Button>
          </Flex>
        }
      >
        Click an amount to see its bookings.
      </PageHeader>

      <div className="page-hero cols-3">
        <div className="hero-panel">
          <div className="stat-label">Left over</div>
          <div className="stat-value hero">
            <Money value={grand?.total ?? 0} />
          </div>
          <div className="stat-caption">
            {totalSavings?.total ? `After ${formatEur(totalSavings.total)} put aside` : "Income minus expenses"}
          </div>
        </div>
        <StatCard
          label="Expenses"
          value={<Money value={-(totalExpense?.total ?? 0)} />}
        />
        <StatCard
          label="Income"
          value={<Money value={totalIncome?.total ?? 0} />}
        />
      </div>

      <div className="sheet-wrap">
        <table className="sheet">
          <thead>
            <tr>
              <th className="sticky-num">#</th>
              <th className="sticky-name">Category</th>
              <th className="col-budget">Budget</th>
              {sheet.headers.map((header, i) => (
                <th key={header} className={monthClass(sheet.monthKeys[i], currentKey)}>
                  {header.split("-")[0]}
                </th>
              ))}
              <th className="col-total">Total</th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row) =>
              row.kind === "section" ? (
                <SectionRow key={row.id} label={row.label} />
              ) : (
                <SheetRow key={row.id} row={row} sheet={sheet} currentKey={currentKey} monthsSoFar={monthsSoFar} year={year} />
              ),
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SectionRow({ label }: { label: string }) {
  return (
    <tr className="sheet-section">
      <td className="sticky-num" />
      <td className="sticky-name">{label}</td>
      <td className="col-budget" />
      {Array.from({ length: 12 }, (_, i) => (
        <td key={i} />
      ))}
      <td className="col-total" />
    </tr>
  );
}

function SheetRow({
  row,
  sheet,
  currentKey,
  monthsSoFar,
  year,
}: {
  row: YearSheetRow;
  sheet: { monthKeys: string[] };
  currentKey: string;
  monthsSoFar: number;
  year: number;
}) {
  const navigate = useNavigate();
  // Category rows open Bookings with that category, for the month or the whole year.
  const isCategory = row.kind === "expense" || row.kind === "savings" || row.kind === "income" || row.kind === "untagged";
  const filter: Record<string, string> = row.kind === "untagged" ? { uncat: "1" } : { category: row.id };
  const open = (month: string, extra: Record<string, string> = {}) =>
    navigate(withMonth("/transactions", month, { ...filter, ...extra }));
  const clickable = (value: number) => isCategory && Math.abs(value) > 0.004;
  return (
    <tr className={rowClass(row)}>
      <td className="sticky-num">{row.number}</td>
      <td className="sticky-name">{row.label}</td>
      <td className="col-budget"><SheetAmount value={row.budget} /></td>
      {row.months.map((value, i) => (
        <td
          key={sheet.monthKeys[i]}
          className={`${cellClass(row, value, row.budget, sheet.monthKeys[i], currentKey)}${clickable(value) ? " sheet-link" : ""}`}
          title={clickable(value) ? `Show ${row.label} bookings` : undefined}
          onClick={clickable(value) ? () => open(sheet.monthKeys[i]) : undefined}
        >
          <SheetAmount value={value} />
        </td>
      ))}
      <td
        className={`col-total ${cellClass(row, row.total, row.budget * monthsSoFar, "", currentKey)}${clickable(row.total) ? " sheet-link" : ""}`}
        title={clickable(row.total) ? `Show all ${row.label} bookings in ${year}` : undefined}
        onClick={clickable(row.total) ? () => open(`${year}-12`, { from: `${year}-01-01`, to: `${year}-12-31` }) : undefined}
      >
        <SheetAmount value={row.total} />
      </td>
    </tr>
  );
}

const wholeEuros = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

/** With cents where they fit, in whole euros where they don't (the width decides, in CSS). */
function SheetAmount({ value }: { value: number }) {
  if (value === 0) return <>{formatSheetNumber(value)}</>;
  return (
    <>
      <span className="sheet-full">{formatSheetNumber(value)}</span>
      <span className="sheet-short">{wholeEuros.format(value)}</span>
    </>
  );
}

function rowClass(row: YearSheetRow): string {
  if (row.kind === "total-expense" || row.kind === "total-income" || row.kind === "total-savings") return "sheet-total";
  if (row.kind === "grand") return "sheet-grand";
  if (row.kind === "income") return "sheet-income";
  return "sheet-expense";
}

function monthClass(monthKey: string, currentKey: string): string {
  const parts: string[] = [];
  if (monthKey === currentKey) parts.push("current");
  if (monthKey > currentKey) parts.push("future");
  return parts.join(" ");
}

function cellClass(row: YearSheetRow, value: number, budget: number, monthKey: string, currentKey: string): string {
  const parts: string[] = [];
  if (monthKey && monthKey === currentKey) parts.push("current");
  if (monthKey && monthKey > currentKey) parts.push("future");
  if (value === 0) parts.push("zero");
  if (row.kind === "expense" && budget > 0 && value > budget + 0.005) parts.push("over");
  if (row.kind === "grand") parts.push(value >= 0 ? "positive" : "negative");
  return parts.join(" ");
}
