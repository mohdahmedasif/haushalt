import { tx } from "./helpers.ts";
import { SEED_CATEGORIES } from "../src/data/categories.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { goldValue, purityShare } from "../src/lib/gold.ts";
import { buildWorth, savingsPutAside } from "../src/lib/worth.ts";
import type { GoldLot } from "../src/types.ts";

function lot(pieces: { grams: number; purity: string }[], totalPaid: number): GoldLot {
  return {
    id: "lot",
    purchasedAt: "2026-01-15",
    grams: pieces.reduce((sum, p) => sum + p.grams, 0),
    purity: "",
    form: "bar",
    dealer: "",
    invoiceRef: "",
    totalPaid,
    pricePerGram: 0,
    note: "",
    pieces: pieces.map((p, i) => ({ id: `p${i}`, form: "bar", note: "", ...p })),
    createdAt: "2026-01-15T00:00:00.000Z",
  };
}

test("purity labels are read as a share of fine gold", () => {
  assert.equal(purityShare("999.9"), 0.9999);
  assert.equal(purityShare("999,9"), 0.9999);
  assert.equal(purityShare("22K (916)"), 0.916);
  assert.equal(purityShare("18K"), 0.75);
  assert.equal(purityShare("585"), 0.585);
  assert.equal(purityShare("unknown"), null);
});

test("each piece counts by its own purity; unreadable ones count at cost", () => {
  const lots = [
    lot([{ grams: 10, purity: "999" }, { grams: 10, purity: "18K (750)" }], 1000),
    lot([{ grams: 5, purity: "?" }], 300),
  ];
  assert.deepEqual(goldValue(lots, 100), { value: 2049, atCost: 1 });
});

test("worth uses the market price when known, else what was paid", () => {
  const base = {
    bankBalance: 0,
    cashOnHand: 0,
    transactions: [],
    categories: [],
    people: [],
    goldLots: [lot([{ grams: 10, purity: "999" }], 700)],
  };
  assert.equal(buildWorth(base).total, 700);
  assert.equal(buildWorth({ ...base, goldPrice: { perGram: 100, asOf: "2026-01-15T00:00:00.000Z" } }).total, 999);
});

test("money that bought listed gold is not counted as savings too", () => {
  const cats = SEED_CATEGORIES;
  const bar = { ...lot([{ grams: 10, purity: "999" }], 700), purchasedAt: "2026-03-10" };
  const buy = tx({ amount: -700, categoryId: "investment", valueDate: "2026-03-12" });
  const fund = tx({ amount: -200, categoryId: "investment", valueDate: "2026-03-12" });
  assert.equal(savingsPutAside([buy, fund], cats, [bar]), 200);
  assert.equal(savingsPutAside([buy, { ...buy, id: "again" }], cats, [bar]), 700, "one bar covers one booking");
  assert.equal(savingsPutAside([{ ...buy, valueDate: "2026-05-12" }], cats, [bar]), 700, "too far apart");
  assert.equal(savingsPutAside([buy], cats), 700);
});
