import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_CATEGORIES, compareCategories } from "../src/data/categories.ts";
import { summarizeMonth } from "../src/lib/summary.ts";
import { buildYearSheet, isEmptyRow, shownMonths } from "../src/lib/report.ts";
import { categoriesForAmount, isDormant } from "../src/ui/CategorySelect.tsx";
import type { Category } from "../src/types.ts";
import { tx } from "./helpers.ts";

const cats = SEED_CATEGORIES;

test("categories sort spending first, then savings, then income", () => {
  const kinds = [...cats].sort(compareCategories).map((c) => c.kind);
  assert.ok(kinds.lastIndexOf("expense") < kinds.indexOf("savings"));
  assert.ok(kinds.lastIndexOf("savings") < kinds.indexOf("income"));
});

test("money put into savings is not spending, and leftover still adds up", () => {
  const ledger = [
    tx({ amount: 3000, categoryId: "salary", valueDate: "2026-02-25" }),
    tx({ amount: -800, categoryId: "rent", valueDate: "2026-02-03" }),
    tx({ amount: -500, categoryId: "investment", valueDate: "2026-02-10" }),
  ];
  const s = summarizeMonth("2026-02", ledger, cats);
  assert.equal(s.income, 3000);
  assert.equal(s.expense, 800);
  assert.equal(s.saved, 500);
  assert.equal(s.leftover, 1700);
});

test("a split part in a savings category counts as saved", () => {
  const ledger = [
    tx({
      amount: -100,
      valueDate: "2026-02-10",
      splits: [
        { id: "a", categoryId: "groceries", amount: 40 },
        { id: "b", categoryId: "investment", amount: 60 },
      ],
    }),
  ];
  const s = summarizeMonth("2026-02", ledger, cats);
  assert.equal(s.expense, 40);
  assert.equal(s.saved, 60);
  assert.equal(s.leftover, -100);
});

test("year sheet has expense, savings and income sections and nets savings out", () => {
  const ledger = [
    tx({ amount: -800, categoryId: "rent", valueDate: "2026-02-03" }),
    tx({ amount: -60, categoryId: "electricity", valueDate: "2026-02-05" }),
    tx({ amount: -500, categoryId: "investment", valueDate: "2026-02-10" }),
    tx({ amount: 3000, categoryId: "salary", valueDate: "2026-02-25" }),
  ];
  const sheet = buildYearSheet(2026, ledger, cats);
  const kinds = new Set(sheet.rows.map((r) => r.kind));
  assert.ok(kinds.has("section") && kinds.has("total-savings"));
  assert.deepEqual(
    sheet.rows.filter((r) => r.kind === "section").map((r) => r.label),
    ["Expenses", "Savings", "Income"],
  );
  assert.equal(sheet.rows.find((r) => r.kind === "total-expense")?.months[1], 860);
  const grand = sheet.rows.find((r) => r.kind === "grand");
  assert.equal(grand?.months[1], 3000 - 860 - 500);
});

test("pickers offer savings for both directions and hide dormant built-ins", () => {
  const outgoing = categoriesForAmount(cats, -10).map((c) => c.id);
  assert.ok(outgoing.includes("investment") && !outgoing.includes("salary"));
  assert.ok(categoriesForAmount(cats, 10).some((c) => c.id === "investment"));

  const base = cats.find((c) => c.id === "travel")!;
  const custom: Category = { ...base, id: "pets", lastUsed: null };
  assert.equal(isDormant({ ...base, lastUsed: null }, "2026-12"), true);
  assert.equal(isDormant({ ...base, lastUsed: "2026-10-01" }, "2026-12"), false);
  assert.equal(isDormant({ ...base, lastUsed: "2026-02-01" }, "2026-12"), true);
  assert.equal(isDormant(custom, "2026-12"), false);
  assert.equal(isDormant({ ...cats.find((c) => c.id === "ignore")!, lastUsed: null }, "2026-12"), false);
});

test("money in, tagged with a spending category, lowers that spending", () => {
  const ledger = [
    tx({ amount: -100, categoryId: "shopping", valueDate: "2026-05-02" }),
    tx({ amount: 30, categoryId: "shopping", valueDate: "2026-05-09" }),
    tx({ amount: 2000, categoryId: "salary", valueDate: "2026-05-25" }),
  ];
  const s = summarizeMonth("2026-05", ledger, cats);
  assert.equal(s.expense, 70);
  assert.equal(s.income, 2000);
  assert.equal(s.byCategory.shopping, -70);
  assert.equal(s.leftover, 1930);
  assert.ok(categoriesForAmount(cats, 30).some((c) => c.id === "shopping"));
});

test("tax categories show in the picker before they are ever used", () => {
  for (const id of ["income_tax", "tax_refund"]) {
    assert.equal(isDormant({ ...cats.find((c) => c.id === id)!, lastUsed: null }), false);
  }
});

test("the year table shows booked months only, and leaves out empty categories", () => {
  const ledger = [
    tx({ amount: -100, categoryId: "groceries", valueDate: "2026-03-05" }),
    tx({ amount: -120, categoryId: "education", valueDate: "2026-04-05", spreadMonths: 3, spreadStart: "2026-04" }),
  ];
  const sheet = buildYearSheet(2026, ledger, cats);
  const names = (list: number[]) => list.map((i) => sheet.headers[i].slice(0, 3));
  assert.deepEqual(names(shownMonths(sheet, "2026-03", "2026-04")), ["Mar", "Apr", "May", "Jun"], "a spread bill still shows");
  const shown = sheet.rows.filter((row) => row.kind === "expense" && !isEmptyRow(row)).map((row) => row.id);
  assert.deepEqual(shown.sort(), ["education", "groceries"]);
  assert.equal(shownMonths(buildYearSheet(2024, ledger, cats), "2026-03", "2026-04").length, 12);
});
