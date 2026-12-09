import type { ImportPreviewRow, Transaction } from "../types";

export interface ImportGap {
  /** Last bank booking already in the ledger. */
  lastImported: string;
  /** Earliest booking in the new file. */
  fileStarts: string;
}

function bookingDay(row: { bookingDate: string; valueDate: string }): string {
  return (row.bookingDate || row.valueDate || "").slice(0, 10);
}

/** Latest booking date among bank bookings already imported. */
export function lastImportedBankDate(ledger: Transaction[]): string | null {
  let latest: string | null = null;
  for (const tx of ledger) {
    if (tx.source !== "bank") continue;
    const day = bookingDay(tx);
    if (day && (!latest || day > latest)) latest = day;
  }
  return latest;
}

/**
 * A file that starts after the last imported booking may have skipped some days:
 * bookings dated in between are in neither file. Overlap (or no history) is fine.
 */
export function findImportGap(preview: ImportPreviewRow[], ledger: Transaction[]): ImportGap | null {
  const lastImported = lastImportedBankDate(ledger);
  if (!lastImported) return null;
  const days = preview.map((item) => bookingDay(item.row)).filter(Boolean).sort();
  const fileStarts = days[0];
  if (!fileStarts || fileStarts <= lastImported) return null;
  return { lastImported, fileStarts };
}
