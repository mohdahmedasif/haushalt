import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { tx } from "./helpers.ts";

const dataDir = mkdtempSync(join(tmpdir(), "haushalt-leftout-"));
process.env.HAUSHALT_DATA_DIR = dataDir;
let store: typeof import("../server/db.ts");

before(async () => {
  store = await import("../server/db.ts");
});

after(() => {
  store.deleteLedger("leftout");
  rmSync(dataDir, { recursive: true, force: true });
});

test("only the category decides whether a booking counts", () => {
  store.withProfile("leftout", () => {
    store.insertTransaction(tx({ id: "a", amount: -20, categoryId: "ignore" }));
    assert.equal(store.getTransaction("a")?.excluded, true);
    store.updateTransaction("a", { categoryId: "groceries" });
    assert.equal(store.getTransaction("a")?.excluded, false, "counts again after leaving Ignore");
    store.updateTransaction("a", {
      splits: [
        { id: "1", categoryId: "to_cash", amount: 15 },
        { id: "2", categoryId: "groceries", amount: 5 },
      ],
    });
    assert.equal(store.getTransaction("a")?.excluded, false, "a split counts line by line");
  });
});
