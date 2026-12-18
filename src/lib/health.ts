import {
  paybackLinks,
  unlinkedRest,
  allLoanOrigins,
  isWaitingToAttach,
  loanOriginStatus,
  loanShare,
  originKind,
  PAYBACK_CATEGORIES,
} from "./lending";
import type { Person, Transaction } from "../types";

export type IssueKind = "unlinked" | "over-repaid" | "no-person" | "stale-reimburse";

export interface LedgerIssue {
  kind: IssueKind;
  txId: string;
  date: string;
  amount: number;
  label: string;
  detail: string;
  /** A safe one-click patch for the booking, when there is one. */
  fix?: Partial<Transaction>;
}

function day(tx: Transaction): string {
  return tx.valueDate || tx.bookingDate;
}

/** Lending and reimbursement bookings whose data does not add up. Newest first. */
export function findLedgerIssues(ledger: Transaction[], people: Person[]): LedgerIssue[] {
  const issues: LedgerIssue[] = [];

  for (const tx of ledger) {
    if (tx.excluded || tx.amount <= 0) continue;
    if (paybackLinks(tx).length) {
      const rest = unlinkedRest(tx);
      if (rest > 0.005) {
        issues.push({
          kind: "unlinked",
          txId: tx.id,
          date: day(tx),
          amount: rest,
          label: tx.counterparty || tx.bookingText || "Incoming",
          detail: "Only part of this money is linked to what it pays back. Open it and link the rest, or it counts as income.",
        });
      }
      continue;
    }
    const tagged = PAYBACK_CATEGORIES.has(tx.categoryId ?? "");
    if (tagged || isWaitingToAttach(tx, ledger, people)) {
      issues.push({
        kind: "unlinked",
        txId: tx.id,
        date: day(tx),
        amount: tx.amount,
        label: tx.counterparty || tx.bookingText || "Incoming",
        detail:
          tx.categoryId === "loan_in"
            ? "You tagged this as paid back. Open it and pick which loan it pays back."
            : tx.categoryId === "reimbursement"
              ? "You tagged this as a refund. Open it and pick the purchase it refunds, or change the category if it isn't one."
              : "This might pay back something you lent or bought. Open it to link it, or ignore this.",
      });
    }
  }

  for (const origin of allLoanOrigins(ledger)) {
    if (originKind(origin) !== "lent") continue;
    const status = loanOriginStatus(origin, ledger);
    if (status.repaid > status.lent + 0.005) {
      issues.push({
        kind: "over-repaid",
        txId: origin.id,
        date: day(origin),
        amount: origin.amount,
        label: origin.counterparty || "Lent",
        detail: `Linked repayments are ${(status.repaid - status.lent).toFixed(2).replace(".", ",")} € more than was lent`,
      });
    }
  }

  for (const tx of ledger) {
    if (tx.amount >= 0) continue;
    const lentLines = tx.splits.filter((line) => line.categoryId === "loan_out");
    if (lentLines.length && lentLines.some((line) => !(line.personId || tx.loanPersonId))) {
      issues.push({
        kind: "no-person",
        txId: tx.id,
        date: day(tx),
        amount: tx.amount,
        label: tx.counterparty || tx.bookingText || "Split booking",
        detail: "Part of this is Lent Out, but not to anyone. Open it and pick who you lent it to.",
      });
    }
  }

  for (const tx of ledger) {
    if (!tx.excluded || tx.reimburseAmount <= 0 || loanShare(tx) > 0) continue;
    issues.push({
      kind: "stale-reimburse",
      txId: tx.id,
      date: day(tx),
      amount: tx.amount,
      label: tx.counterparty || tx.bookingText || "Booking",
      detail: "Excluded, but still marked as money coming back",
      fix: { reimburseAmount: 0 },
    });
  }

  return issues.sort((a, b) => b.date.localeCompare(a.date));
}
