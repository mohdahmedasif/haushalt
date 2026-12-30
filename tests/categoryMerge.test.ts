import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { suggestCategory } from "../src/lib/categorize.ts";

const dataDir = mkdtempSync(join(tmpdir(), "haushalt-merge-"));
process.env.HAUSHALT_DATA_DIR = dataDir;
type Db = typeof import("../server/db.ts");
let store: Db;

before(async () => {
  store = await import("../server/db.ts");
});

after(() => {
  store.deleteLedger("merge-test");
  store.deleteLedger("tax");
  store.deleteLedger("fresh");
  rmSync(dataDir, { recursive: true, force: true });
});

function seedOldCategories() {
  const insert = store.db.prepare(
    `INSERT INTO categories (id, name, kind, budget, color, sort, exclude_from_budget, show_in_report)
     VALUES (?, ?, 'expense', ?, '#000000', 1, 0, 1)`,
  );
  insert.run("heating", "Heating Bill", 40);
  insert.run("internal", "Internal Transfer", 0);
  insert.run("radio", "Radio Tax", 20);
  insert.run("government", "Government Fee", 0);
  store.db.prepare("UPDATE categories SET budget = 60, name = 'Electricity Bill' WHERE id = 'electricity'").run();
  store.db.prepare("UPDATE categories SET name = 'My phone' WHERE id = 'mobile'").run();
  store.db.prepare("UPDATE categories SET name = 'Money Lent' WHERE id = 'loan_out'").run();
  store.db.prepare("UPDATE categories SET name = 'ATM to cash' WHERE id = 'to_cash'").run();
}

function addTx(id: string, amount: number, categoryId: string | null, splits: unknown[] = []) {
  store.db
    .prepare(
      `INSERT INTO transactions (id, fingerprint, booking_date, value_date, month, amount, category_id, splits, counterparty, purpose, created_at)
       VALUES (?, ?, '2026-03-02', '2026-03-02', '2026-03', ?, ?, ?, 'Example Energy', '', '2026-03-02')`,
    )
    .run(id, `fp-${id}`, amount, categoryId, JSON.stringify(splits));
}

test("merging moves bookings, split parts, rules and budgets, then never runs again", () => {
  store.withProfile("merge-test", () => {
    seedOldCategories();
    addTx("whole", -30, "heating");
    addTx("own", 80, "internal");
    addTx("both", -100, null, [
      { id: "a", categoryId: "electricity", amount: 70 },
      { id: "b", categoryId: "heating", amount: 30 },
    ]);
    addTx("three", -100, null, [
      { id: "a", categoryId: "groceries", amount: 20 },
      { id: "b", categoryId: "heating", amount: 30 },
      { id: "c", categoryId: "electricity", amount: 50 },
    ]);
    store.db
      .prepare(`INSERT INTO rules (id, priority, category_id, field, match, value, note, learned) VALUES ('r-x', 10, 'radio', 'counterparty', 'contains', 'Example Radio', '', 0)`)
      .run();

    store.ensureSeedCategories();

    const cats = store.listCategories();
    const ids = new Set(cats.map((c) => c.id));
    assert.ok(!ids.has("heating") && !ids.has("radio") && !ids.has("government"));
    const electricity = cats.find((c) => c.id === "electricity")!;
    assert.equal(electricity.name, "Utilities");
    assert.equal(electricity.budget, 100);
    assert.equal(cats.find((c) => c.id === "mobile")!.name, "My phone", "a name the user chose is kept");
    assert.equal(cats.find((c) => c.id === "taxation")!.name, "Taxes & Government");
    assert.equal(cats.find((c) => c.id === "loan_out")!.name, "Lent Out");
    assert.equal(cats.find((c) => c.id === "to_cash")!.name, "Cash Withdrawal");

    assert.equal(store.getTransaction("whole")!.categoryId, "electricity");
    const own = store.getTransaction("own")!;
    assert.deepEqual([own.categoryId, own.excluded], ["ignore", true]);
    const both = store.getTransaction("both")!;
    assert.deepEqual([both.categoryId, both.splits], ["electricity", []]);
    const three = store.getTransaction("three")!;
    assert.deepEqual(
      three.splits.map((line) => [line.categoryId, line.amount]),
      [
        ["groceries", 20],
        ["electricity", 80],
      ],
    );
    assert.equal(store.listRules().find((r) => r.id === "r-x")!.categoryId, "taxation");

    const backups = readdirSync(join(dataDir, "backups"));
    assert.equal(backups.length, 1);
    assert.match(backups[0], /^merge-test-before-category-merge-/);

    store.ensureSeedCategories();
    assert.equal(readdirSync(join(dataDir, "backups")).length, 1, "a second run finds nothing to merge");
    assert.equal(store.listCategories().find((c) => c.id === "electricity")!.budget, 100);
  });
});

test("a new ledger starts with the merged set and needs no backup", () => {
  store.withProfile("fresh", () => {
    const ids = store.listCategories().map((c) => c.id);
    assert.ok(!ids.includes("heating") && ids.includes("electricity"));
    assert.ok(store.listRules().every((r) => r.categoryId !== "radio"));
  });
  const backups = join(dataDir, "backups");
  const names = readdirSync(dataDir).includes("backups") ? readdirSync(backups) : [];
  assert.ok(names.every((name) => !name.startsWith("fresh-")));
});

test("an existing ledger gets the tax categories, and tax office bookings follow their sign", () => {
  store.withProfile("tax", () => {
    store.db.exec("DELETE FROM categories WHERE id IN ('income_tax', 'tax_refund')");
    store.db.exec("DELETE FROM rules WHERE category_id = 'income_tax'");
    store.db.exec("UPDATE rules SET category_id = 'tax_return' WHERE category_id = 'tax_refund'");
    store.ensureSeedCategories();

    const kind = (id: string) => store.listCategories().find((c) => c.id === id)?.kind;
    assert.deepEqual([kind("income_tax"), kind("tax_refund")], ["expense", "income"]);
    const guess = (amount: number) =>
      suggestCategory(
        { amount, bookingText: "", purpose: "", counterparty: "Finanzamt Example", iban: "" },
        store.listRules(),
        [],
      )?.categoryId;
    assert.deepEqual([guess(-200), guess(200)], ["income_tax", "tax_refund"]);

    store.db.exec("UPDATE rules SET category_id = 'other_income' WHERE id = 'r-tax-finanzamt'");
    store.db.exec("DELETE FROM rules WHERE id = 'r-tax-out-finanzamt'");
    store.ensureSeedCategories();
    const rules = store.listRules();
    assert.equal(rules.find((r) => r.id === "r-tax-finanzamt")!.categoryId, "other_income", "a later change is kept");
    assert.ok(!rules.some((r) => r.id === "r-tax-out-finanzamt"), "a deleted rule stays deleted");
  });
});
