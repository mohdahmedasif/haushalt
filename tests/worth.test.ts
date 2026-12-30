import assert from "node:assert/strict";
import { test } from "node:test";
import { buildWorth, savingsPutAside } from "../src/lib/worth.ts";
import { SEED_CATEGORIES } from "../src/data/categories.ts";
import { tx } from "./helpers.ts";

const categories = SEED_CATEGORIES.map((c) => ({ ...c }));

test("savings counts money moved out to savings, less what came back", () => {
  const rows = [
    tx({ amount: -500, categoryId: "investment" }),
    tx({ amount: -200, categoryId: "investment" }),
    tx({ amount: 100, categoryId: "investment" }),
    tx({ amount: -300, categoryId: "investment", excluded: true }),
    tx({ amount: -50, categoryId: "groceries" }),
    tx({
      amount: -1000,
      categoryId: "rent",
      splits: [
        { id: "a", categoryId: "rent", amount: 900 },
        { id: "b", categoryId: "investment", amount: 100 },
      ],
    }),
  ];
  assert.equal(savingsPutAside(rows, categories), 700);
});

test("worth adds bank, cash, savings and gold", () => {
  const worth = buildWorth({
    bankBalance: 1000,
    cashOnHand: 50,
    transactions: [tx({ amount: -200, categoryId: "investment" })],
    categories,
    people: [],
    goldLots: [],
  });
  assert.equal(worth.liquid, 1050);
  assert.equal(worth.total, 1250);
});
