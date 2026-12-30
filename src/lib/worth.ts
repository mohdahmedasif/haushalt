import { daysBetween } from "./dates";
import { round2 } from "./money";
import { goldTotals, goldValue } from "./gold";
import { allLoanOrigins, buildLending, loanOriginStatus, originKind } from "./lending";
import type { Category, GoldLot, GoldPrice, Person, Transaction } from "../types";

export type WorthKey = "bank" | "cash" | "savings" | "owed" | "refunds" | "gold";

export interface WorthPart {
  key: WorthKey;
  label: string;
  value: number;
  /** Only what the label and number do not already say; may be empty. */
  caption: string;
  /** Page that explains the number. */
  path: string;
}

export interface Worth {
  total: number;
  /** Bank + cash: money you can spend today. */
  liquid: number;
  parts: WorthPart[];
}

/** How far apart a gold purchase and its booking may be dated. */
const GOLD_BOOKING_DAYS = 7;

/**
 * Net amount moved into Savings or Investment categories over all time (positive = put aside).
 * Money that bought gold listed on the Gold page is left out: the gold itself is counted.
 */
export function savingsPutAside(transactions: Transaction[], categories: Category[], goldLots: GoldLot[] = []): number {
  const unmatched = goldLots.filter((lot) => lot.totalPaid > 0 && lot.purchasedAt);
  const boughtGold = (tx: Transaction, paid: number) => {
    const day = tx.valueDate || tx.bookingDate;
    if (tx.amount >= 0 || !day) return false;
    const i = unmatched.findIndex(
      (lot) =>
        Math.abs(lot.totalPaid - paid) < 0.005 && Math.abs(daysBetween(lot.purchasedAt, day)) <= GOLD_BOOKING_DAYS,
    );
    if (i >= 0) unmatched.splice(i, 1);
    return i >= 0;
  };
  const savingsIds = new Set(categories.filter((c) => c.kind === "savings").map((c) => c.id));
  let total = 0;
  for (const tx of transactions) {
    if (tx.excluded || tx.amount === 0) continue;
    const sign = tx.amount < 0 ? -1 : 1;
    if (tx.splits.length) {
      for (const line of tx.splits) {
        if (savingsIds.has(line.categoryId) && !boughtGold(tx, Math.abs(line.amount))) total += sign * Math.abs(line.amount);
      }
    } else if (tx.categoryId && savingsIds.has(tx.categoryId) && !boughtGold(tx, Math.abs(tx.amount))) {
      total += tx.amount;
    }
  }
  return Math.max(0, round2(-total));
}

/** Everything you have: bank, cash, savings, money owed back and gold (at today's price when known). */
export function buildWorth({
  bankBalance,
  cashOnHand,
  transactions,
  categories,
  people,
  goldLots,
  goldPrice = null,
}: {
  bankBalance: number | null;
  cashOnHand: number;
  transactions: Transaction[];
  categories: Category[];
  people: Person[];
  goldLots: GoldLot[];
  goldPrice?: GoldPrice | null;
}): Worth {
  const owedRows = buildLending(people, transactions).filter((row) => row.outstanding > 0.005);
  const owed = owedRows.reduce((sum, row) => sum + row.outstanding, 0);
  const refunds = allLoanOrigins(transactions)
    .filter((tx) => originKind(tx) === "back")
    .map((tx) => loanOriginStatus(tx, transactions))
    .filter((s) => !s.settled);
  const refundTotal = refunds.reduce((sum, s) => sum + s.outstanding, 0);
  const gold = goldTotals(goldLots);
  const savings = savingsPutAside(transactions, categories, goldLots);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const parts: WorthPart[] = [
    { key: "bank", label: "Bank", value: round2(bankBalance ?? 0), caption: "", path: "/transactions" },
    { key: "cash", label: "Cash", value: round2(cashOnHand), caption: "", path: "/cash" },
    {
      key: "savings",
      label: "Savings",
      value: savings,
      caption: "Amount put in",
      path: "/year",
    },
    {
      key: "owed",
      label: "Owed to you",
      value: round2(owed),
      caption: owedRows.length ? plural(owedRows.length, "person", "people") : "",
      path: "/people",
    },
    {
      key: "refunds",
      label: "Refunds due",
      value: round2(refundTotal),
      caption: refunds.length ? plural(refunds.length, "refund", "refunds") + " open" : "",
      path: "/refunds",
    },
    {
      key: "gold",
      label: "Gold",
      value: goldPrice ? goldValue(goldLots, goldPrice.perGram).value : gold.paid,
      caption: gold.lots && !goldPrice ? "At what you paid" : "",
      path: "/gold",
    },
  ];
  const total = round2(parts.reduce((sum, part) => sum + part.value, 0));
  return { total, liquid: round2(parts[0].value + parts[1].value), parts };
}
