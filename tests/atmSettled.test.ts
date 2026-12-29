import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { ParsedRow } from "../src/types.ts";
import { previewRow, tx } from "./helpers.ts";

const dataDir = mkdtempSync(join(tmpdir(), "haushalt-atm-"));
process.env.HAUSHALT_DATA_DIR = dataDir;
let store: typeof import("../server/db.ts");

before(async () => {
  store = await import("../server/db.ts");
});

after(() => {
  store.deleteLedger("atm");
  rmSync(dataDir, { recursive: true, force: true });
});

const settled = (purpose: string, amount = -500): ParsedRow => ({
  ...previewRow("2026-03-11").row,
  bookingDate: "2026-03-11",
  valueDate: "2026-03-10",
  bookingText: "BARGELDAUSZAHLUNG",
  counterparty: "EXAMPLE STREET//EXAMPLE BANK",
  endToEndRef: "",
  fingerprint: `settled-${purpose}`,
  info: "Umsatz gebucht",
  purpose,
  amount,
});

test("a settled ATM withdrawal replaces its pending line instead of counting twice", () => {
  store.withProfile("atm", () => {
    const pending = tx({
      id: "pending",
      source: "bank",
      amount: -500,
      bookingDate: "2026-03-11",
      valueDate: "",
      categoryId: "to_cash",
      counterparty: "GA NR0000",
      purpose: "10.03/20.05UHR",
      info: "Umsatz vorgemerkt",
    });
    store.insertTransaction(pending);
    store.syncWalletForBankTransfer(pending);

    assert.equal(store.findImportMatch(settled("2026-03-10T20:06 Debitk.0"))?.kind, undefined, "another minute");
    assert.equal(store.findImportMatch(settled("2026-03-10T20:05 Debitk.0", -400))?.kind, undefined, "another amount");

    const row = settled("2026-03-10T20:05 Debitk.0");
    const match = store.findImportMatch(row);
    assert.deepEqual([match?.kind, match?.tx.id], ["atm", "pending"]);
    store.adoptImportedDetails("pending", row);
    const now = store.getTransaction("pending")!;
    assert.deepEqual([now.info, now.valueDate, now.categoryId], ["Umsatz gebucht", "2026-03-10", "to_cash"]);
    assert.equal(store.cashBalance(), 500);
    assert.equal(store.findImportMatch(row)?.kind, "fingerprint", "the next file knows it");
  });
});
