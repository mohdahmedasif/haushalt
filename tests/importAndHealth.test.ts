import assert from "node:assert/strict";
import { test } from "node:test";
import { findImportGap } from "../src/lib/importGap.ts";
import { findLedgerIssues } from "../src/lib/health.ts";
import { person, previewRow, tx } from "./helpers.ts";

test("a file that starts after the last import is flagged as a possible gap", () => {
  const ledger = [tx({ bookingDate: "2026-03-10" }), tx({ bookingDate: "2026-03-23" })];
  const gap = findImportGap([previewRow("2026-03-24"), previewRow("2026-04-02")], ledger);
  assert.deepEqual(gap, { lastImported: "2026-03-23", fileStarts: "2026-03-24" });
});

test("overlapping files, empty ledgers and cash bookings do not warn", () => {
  const ledger = [tx({ bookingDate: "2026-03-23" })];
  assert.equal(findImportGap([previewRow("2026-03-23")], ledger), null);
  assert.equal(findImportGap([previewRow("2026-03-01"), previewRow("2026-04-01")], ledger), null);
  assert.equal(findImportGap([previewRow("2026-04-01")], []), null);
  assert.equal(findImportGap([previewRow("2026-04-01")], [tx({ bookingDate: "2026-03-01", source: "cash" })]), null);
});

test("health check finds unlinked paybacks, split loans without a person and leftover reimburse amounts", () => {
  const people = [person("p-a", "Alex Example")];
  const ledger = [
    tx({ id: "paid", amount: 50, categoryId: "loan_in", counterparty: "Somebody" }),
    tx({
      id: "split",
      amount: -100,
      splits: [
        { id: "s1", categoryId: "groceries", amount: 40 },
        { id: "s2", categoryId: "loan_out", amount: 60 },
      ],
      reimburseAmount: 60,
    }),
    tx({ id: "ignored", amount: -20, categoryId: "ignore", excluded: true, reimburseAmount: 20 }),
  ];
  const issues = findLedgerIssues(ledger, people);
  const kinds = Object.fromEntries(issues.map((issue) => [issue.txId, issue.kind]));
  assert.equal(kinds.paid, "unlinked");
  assert.equal(kinds.split, "no-person");
  assert.equal(kinds.ignored, "stale-reimburse");
  assert.deepEqual(issues.find((issue) => issue.txId === "ignored")?.fix, { reimburseAmount: 0 });
});

test("health check reports a loan that got more back than was lent", () => {
  const people = [person("p-a", "Alex Example")];
  const ledger = [
    tx({ id: "lent", amount: -100, categoryId: "loan_out", reimburseAmount: 100, loanPersonId: "p-a", counterparty: "Alex Example" }),
    tx({ id: "back", amount: 130, categoryId: "loan_in", loanOriginId: "lent", counterparty: "Alex Example" }),
  ];
  const issues = findLedgerIssues(ledger, people);
  assert.deepEqual(issues.map((issue) => [issue.txId, issue.kind]), [["lent", "over-repaid"]]);
});
