import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_CATEGORIES } from "../src/data/categories.ts";
import { firstBookedMonth } from "../src/lib/dates.ts";
import { lastDayBeforeBooks } from "../src/lib/importGap.ts";
import { buildLending } from "../src/lib/lending.ts";
import { runningBalanceById } from "../src/lib/runningBalance.ts";
import { summarizeMonth } from "../src/lib/summary.ts";
import type { Person } from "../src/types.ts";
import { tx } from "./helpers.ts";

const jane: Person = { id: "jane", name: "Jane Example", role: "borrower", aliases: ["Jane Example"], ibans: [], notes: "" };
const loan = tx({
  id: "old-1",
  source: "old",
  valueDate: "2026-07-31",
  amount: -300,
  categoryId: "loan_out",
  loanPersonId: "jane",
  loanDirection: "lent",
  reimburseAmount: 300,
});
const payback = tx({
  id: "back-1",
  valueDate: "2026-08-10",
  amount: 100,
  categoryId: "loan_in",
  loanPersonId: "jane",
  loanDirection: "repaid",
  loanOriginId: "old-1",
  loanLinks: [{ originId: "old-1", amount: 100 }],
});
const ledger = [loan, payback];

test("an old loan is owed to you and paybacks lower it", () => {
  const [row] = buildLending([jane], ledger);
  assert.deepEqual([row.lent, row.repaid, row.outstanding], [300, 100, 200]);
});

test("an old loan leaves the bank balance and every month alone", () => {
  assert.equal(runningBalanceById(ledger, 1000).get("back-1"), 1100);
  for (const month of ["2026-07", "2026-08"]) {
    const { income, expense } = summarizeMonth(month, ledger, SEED_CATEGORIES);
    assert.deepEqual([income, expense], [0, 0]);
  }
  const partlyKept = { ...loan, reimburseAmount: 200 };
  assert.equal(summarizeMonth("2026-07", [partlyKept], SEED_CATEGORIES).expense, 0);
});

test("the books still begin with the first real booking", () => {
  assert.equal(firstBookedMonth(ledger), "2026-08");
  assert.equal(lastDayBeforeBooks(ledger), "2026-08-09");
});
