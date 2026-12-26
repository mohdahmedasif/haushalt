import { round2 } from "./money";
import type { Transaction } from "../types";

export function bankChronological(transactions: Transaction[]): Transaction[] {
  return transactions
    .filter((tx) => tx.source === "bank")
    .sort((a, b) => {
      const va = a.valueDate || a.bookingDate;
      const vb = b.valueDate || b.bookingDate;
      if (va !== vb) return va.localeCompare(vb);
      const book = (a.bookingDate || "").localeCompare(b.bookingDate || "");
      if (book !== 0) return book;
      return a.id.localeCompare(b.id);
    });
}

/** Running Girokonto after each bank booking, starting from the opening balance. */
export function runningBalanceById(transactions: Transaction[], openingBalance = 0): Map<string, number> {
  const map = new Map<string, number>();
  let balance = round2(openingBalance);
  for (const tx of bankChronological(transactions)) {
    balance = round2(balance + tx.amount);
    map.set(tx.id, balance);
  }
  return map;
}

