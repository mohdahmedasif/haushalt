import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_CATEGORIES } from "../src/data/categories.ts";
import { detectContracts, type DetectedContract } from "../src/lib/contracts.ts";
import { sameDayLater } from "../src/lib/dates.ts";
import { buildForecast } from "../src/lib/forecast.ts";
import { buildInsights } from "../src/lib/insights.ts";
import { buildYearSheet } from "../src/lib/report.ts";
import { summarizeMonth } from "../src/lib/summary.ts";
import { tx } from "./helpers.ts";

const salary = (date: string) => tx({ valueDate: date, amount: 3000, categoryId: "salary", counterparty: "Example GmbH" });
const monthly = (...dates: string[]) =>
  detectContracts(
    dates.map((valueDate) =>
      tx({ valueDate, amount: -50, counterparty: "Example Energy", bookingText: "FOLGELASTSCHRIFT", mandateRef: "M-1" }),
    ),
    dates[dates.length - 1],
  );
const forecast = (transactions: ReturnType<typeof tx>[], asOf: string, contracts: DetectedContract[] = [], bankAsOf?: string) =>
  buildForecast({ transactions, contracts, bankBalance: 1000, cashOnHand: 0, asOf, bankAsOf });

test("a salary paid a few days early moves payday to next month", () => {
  const paid = [salary("2026-09-28"), salary("2026-10-28"), salary("2026-11-28"), salary("2026-12-23")];
  assert.equal(forecast(paid, "2026-12-26").nextSalaryDate, "2027-01-28");
  assert.equal(forecast(paid.slice(0, 3), "2026-12-26").nextSalaryDate, "2026-12-28");
});

test("a payment due after the last import but before today still counts", () => {
  const paid = [salary("2026-10-28"), salary("2026-11-28")];
  const contracts = monthly("2026-10-24", "2026-11-24");
  const result = forecast(paid, "2026-12-26", contracts, "2026-12-23");
  assert.equal(result.upcoming.length, 1);
  assert.equal(result.availableUntilSalary, 950);
});

test("a payment on the 31st is next due on a day that exists", () => {
  assert.equal(sameDayLater("2026-01-31", 1), "2026-02-28");
  assert.equal(sameDayLater("2026-11-30", 3), "2027-02-28");
  assert.equal(monthly("2025-12-31", "2026-01-31")[0].nextExpected, "2026-02-28");
});

test("investing is measured only from the first booked month", () => {
  const categories = SEED_CATEGORIES.map((c) => (c.id === "investment" ? { ...c, budget: 100 } : c));
  const booked = ["2026-11-05", "2026-12-05"].map((valueDate) => tx({ valueDate, amount: -100, categoryId: "investment" }));
  const report = buildInsights(2026, booked, categories, new Date(2026, 11, 26));
  assert.equal(report.investment.monthsElapsed, 2);
  assert.equal(report.investment.vsPace, 0);
});

test("the Year total matches the months, untagged bookings included", () => {
  const booked = [
    tx({ valueDate: "2026-12-01", amount: -40, categoryId: "groceries" }),
    tx({ valueDate: "2026-12-02", amount: -15 }),
    tx({ valueDate: "2026-12-03", amount: 100 }),
  ];
  const sheet = buildYearSheet(2026, booked, SEED_CATEGORIES);
  const grand = sheet.rows.find((row) => row.kind === "grand");
  assert.equal(grand?.total, 45);
  assert.equal(grand?.total, summarizeMonth("2026-12", booked, SEED_CATEGORIES).leftover);
  assert.deepEqual(sheet.rows.filter((row) => row.kind === "untagged").map((row) => row.total), [15, 100]);
});
