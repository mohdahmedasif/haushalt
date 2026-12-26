import { goldTotals, goldValue } from "./gold";
import { allLoanOrigins, buildLending, loanOriginStatus, originKind } from "./lending";
import type { Category, GoldLot, GoldPrice, Person, Transaction } from "../types";

export type WorthKey = "bank" | "cash" | "savings" | "owed" | "refunds" | "gold";

export interface WorthPart {
  key: WorthKey;
  label: string;
  value: number;
  /** Short note on where the number comes from. */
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Net amount moved into Savings or Investment categories over all time (positive = put aside). */
export function savingsPutAside(transactions: Transaction[], categories: Category[]): number {
  const savingsIds = new Set(categories.filter((c) => c.kind === "savings").map((c) => c.id));
  let total = 0;
  for (const tx of transactions) {
    if (tx.excluded || tx.amount === 0) continue;
    const sign = tx.amount < 0 ? -1 : 1;
    if (tx.splits.length) {
      for (const line of tx.splits) {
        if (savingsIds.has(line.categoryId)) total += sign * Math.abs(line.amount);
      }
    } else if (tx.categoryId && savingsIds.has(tx.categoryId)) {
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
  const savings = savingsPutAside(transactions, categories);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const parts: WorthPart[] = [
    { key: "bank", label: "Bank", value: round2(bankBalance ?? 0), caption: "Girokonto", path: "/transactions" },
    { key: "cash", label: "Cash", value: round2(cashOnHand), caption: "In your wallet", path: "/cash" },
    {
      key: "savings",
      label: "Savings",
      value: savings,
      caption: "Moved to savings and investments",
      path: "/year",
    },
    {
      key: "owed",
      label: "Owed to you",
      value: round2(owed),
      caption: owedRows.length ? plural(owedRows.length, "person", "people") : "Nobody",
      path: "/people",
    },
    {
      key: "refunds",
      label: "Refunds due",
      value: round2(refundTotal),
      caption: refunds.length ? plural(refunds.length, "refund", "refunds") + " open" : "None open",
      path: "/refunds",
    },
    {
      key: "gold",
      label: "Gold",
      value: goldPrice ? goldValue(goldLots, goldPrice.perGram).value : gold.paid,
      caption: !gold.lots ? "None recorded" : goldPrice ? "At the current gold price" : "At what you paid",
      path: "/gold",
    },
  ];
  const total = round2(parts.reduce((sum, part) => sum + part.value, 0));
  return { total, liquid: round2(parts[0].value + parts[1].value), parts };
}
