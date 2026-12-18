import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_CATEGORIES } from "../src/data/categories.ts";
import {
  allocateRepayment,
  buildLending,
  loanOriginStatus,
  normalizeReimburse,
  unlinkPatch,
  unlinkedRest,
} from "../src/lib/lending.ts";
import { findLedgerIssues } from "../src/lib/health.ts";
import { summarizeMonth } from "../src/lib/summary.ts";
import type { Transaction } from "../src/types.ts";
import { person, tx } from "./helpers.ts";

const alex = person("p-alex", "Alex Example");
const sam = person("p-sam", "Sam Example");

function lent(id: string, amount: number, date: string, personId = alex.id): Transaction {
  return normalizeReimburse(
    tx({ id, amount: -amount, valueDate: date, categoryId: "loan_out", loanPersonId: personId, counterparty: "Alex Example" }),
  );
}

test("one repayment can pay back two loans", () => {
  const a = lent("a", 100, "2026-01-05");
  const b = lent("b", 50, "2026-02-05");
  const back = normalizeReimburse(
    tx({
      id: "back",
      amount: 150,
      valueDate: "2026-03-01",
      counterparty: "Alex Example",
      categoryId: "loan_in",
      loanLinks: [
        { originId: "a", amount: 100 },
        { originId: "b", amount: 50 },
      ],
    }),
  );
  const ledger = [a, b, back];
  assert.equal(back.loanOriginId, "a");
  assert.equal(loanOriginStatus(a, ledger).outstanding, 0);
  assert.equal(loanOriginStatus(b, ledger).outstanding, 0);
  const row = buildLending([alex], ledger)[0];
  assert.deepEqual([row.lent, row.repaid, row.outstanding], [150, 150, 0]);
  assert.equal(row.lines.filter((l) => l.direction === "repaid").length, 1, "one line per repayment");

  const after = { ...back, ...unlinkPatch(back, "a", ledger) } as Transaction;
  assert.deepEqual(after.loanLinks, [{ originId: "b", amount: 50 }]);
  assert.equal(after.loanOriginId, "b");
});

test("links never add up to more than the payment", () => {
  const back = normalizeReimburse(
    tx({ amount: 60, loanLinks: [{ originId: "a", amount: 50 }, { originId: "b", amount: 50 }] }),
  );
  assert.deepEqual(back.loanLinks, [
    { originId: "a", amount: 50 },
    { originId: "b", amount: 10 },
  ]);
});

test("an old row with only loanOriginId still counts in full", () => {
  const a = lent("a", 80, "2026-01-05");
  const back = tx({ amount: 30, valueDate: "2026-02-01", loanOriginId: "a", categoryId: "loan_in" });
  assert.equal(loanOriginStatus(a, [a, back]).repaid, 30);
});

test("allocate spreads a repayment over open loans, oldest first", () => {
  const a = lent("a", 100, "2026-01-05");
  const b = lent("b", 50, "2026-02-05");
  const partial = tx({ amount: 40, loanLinks: [{ originId: "a", amount: 40 }], valueDate: "2026-02-10" });
  const ledger = [a, b, partial];
  const open = [loanOriginStatus(b, ledger), loanOriginStatus(a, ledger)];
  assert.deepEqual(allocateRepayment(80, open), [
    { originId: "a", amount: 60 },
    { originId: "b", amount: 20 },
  ]);
});

test("only the linked part of a repayment is left out of income", () => {
  const purchase = normalizeReimburse(
    tx({ id: "shop", amount: -40, valueDate: "2026-03-02", categoryId: "shopping", reimburseAmount: 40 }),
  );
  const refund = normalizeReimburse(
    tx({
      id: "refund",
      amount: 100,
      valueDate: "2026-03-10",
      categoryId: "reimbursement",
      loanLinks: [{ originId: "shop", amount: 40 }],
    }),
  );
  const s = summarizeMonth("2026-03", [purchase, refund], SEED_CATEGORIES);
  assert.equal(s.expense, 0);
  assert.equal(s.income, 60);
  assert.equal(unlinkedRest(refund), 60);
  const issue = findLedgerIssues([purchase, refund], []).find((i) => i.txId === "refund");
  assert.equal(issue?.kind, "unlinked");
  assert.equal(issue?.amount, 60);
});

test("each lent split part can belong to a different person", () => {
  const dinner = normalizeReimburse(
    tx({
      id: "dinner",
      amount: -90,
      valueDate: "2026-04-01",
      splits: [
        { id: "me", categoryId: "recreation", amount: 30 },
        { id: "x", categoryId: "loan_out", amount: 30, personId: alex.id },
        { id: "y", categoryId: "loan_out", amount: 30, personId: sam.id },
      ],
    }),
  );
  assert.equal(dinner.reimburseAmount, 60);
  const fromSam = normalizeReimburse(
    tx({ amount: 30, valueDate: "2026-04-05", counterparty: "Sam Example", loanLinks: [{ originId: "dinner", amount: 30 }] }),
  );
  const rows = buildLending([alex, sam], [dinner, fromSam]);
  const byName = Object.fromEntries(rows.map((r) => [r.person.id, r]));
  assert.deepEqual([byName[alex.id].lent, byName[alex.id].outstanding], [30, 30]);
  assert.deepEqual([byName[sam.id].lent, byName[sam.id].outstanding], [30, 0]);
  assert.equal(findLedgerIssues([dinner], [alex, sam]).filter((i) => i.kind === "no-person").length, 0);
});

test("a payback booked before the loan can still be linked to it", async () => {
  const { openOriginsForAttach } = await import("../src/lib/lending.ts");
  const loan = lent("later", 50, "2026-12-05");
  const early = tx({ id: "early", amount: 50, valueDate: "2026-11-30", counterparty: "Alex Example" });
  const tooEarly = tx({ id: "too-early", amount: 50, valueDate: "2026-10-01", counterparty: "Alex Example" });
  assert.ok(openOriginsForAttach(early, [alex], [loan, early]).some((s) => s.origin.id === "later"));
  assert.ok(!openOriginsForAttach(tooEarly, [alex], [loan, tooEarly]).some((s) => s.origin.id === "later"));
});

test("a payback split into a linked part and an Ignore part has nothing left to link", () => {
  const tx = {
    id: "in",
    amount: 700,
    excluded: false,
    loanOriginId: "o",
    loanLinks: [{ originId: "o", amount: 300 }],
    splits: [
      { id: "a", categoryId: "loan_in", amount: 300 },
      { id: "b", categoryId: "ignore", amount: 400 },
    ],
  } as unknown as Transaction;
  assert.equal(unlinkedRest(tx), 0);
  assert.equal(unlinkedRest({ ...tx, splits: [] } as Transaction), 400);
});
