import type { LoanLink, Person, Transaction } from "../types";

export interface LendingLine {
  id: string;
  date: string;
  amount: number;
  direction: "lent" | "repaid";
  purpose: string;
}

export interface LendingRow {
  person: Person;
  lent: number;
  repaid: number;
  outstanding: number;
  lines: LendingLine[];
}

export interface LoanOriginStatus {
  origin: Transaction;
  lent: number;
  repaid: number;
  outstanding: number;
  settled: boolean;
  installments: Transaction[];
}

/** Lent Out part of a booking — loans to a person are always paid back in full by default. */
export function loanShare(tx: Pick<Transaction, "amount" | "categoryId" | "splits">): number {
  if (tx.amount >= 0) return 0;
  if (tx.splits.length) {
    return round2(
      tx.splits.filter((line) => line.categoryId === "loan_out").reduce((sum, line) => sum + Math.abs(line.amount), 0),
    );
  }
  return tx.categoryId === "loan_out" ? Math.abs(tx.amount) : 0;
}

/** "lent" for loans to a person (repayment wording), "back" for refunds and reimbursements. */
export type OriginKind = "lent" | "back";

export function originKind(tx: Transaction): OriginKind {
  return loanShare(tx) > 0 ? "lent" : "back";
}

/** Keeps reimburseAmount / loanDirection consistent with amount, category and links. */
export function normalizeReimburse<T extends Transaction>(tx: T): T {
  if (tx.amount >= 0) {
    const loanLinks = cleanLinks(paybackLinks(tx), tx.amount);
    return {
      ...tx,
      reimburseAmount: 0,
      loanLinks,
      loanOriginId: loanLinks[0]?.originId ?? null,
      loanDirection: loanLinks.length || tx.categoryId === "loan_in" ? "repaid" : null,
    };
  }
  let amount = Math.max(0, Number(tx.reimburseAmount) || 0);
  if (amount === 0) amount = loanShare(tx);
  amount = round2(Math.min(amount, Math.abs(tx.amount)));
  return {
    ...tx,
    reimburseAmount: amount,
    loanDirection: amount > 0 ? "lent" : null,
    loanOriginId: null,
    loanLinks: [],
  };
}

/**
 * The outgoing bookings an incoming payment pays back. Older rows (and callers that
 * only set loanOriginId) count as one link for the whole amount.
 */
export function paybackLinks(tx: Pick<Transaction, "amount" | "loanOriginId"> & { loanLinks?: LoanLink[] }): LoanLink[] {
  if (tx.amount <= 0) return [];
  if (tx.loanLinks?.length) return tx.loanLinks;
  return tx.loanOriginId ? [{ originId: tx.loanOriginId, amount: tx.amount }] : [];
}

/** One link per origin, positive amounts, and never more than the payment itself. */
export function cleanLinks(links: LoanLink[], total: number): LoanLink[] {
  const merged: LoanLink[] = [];
  for (const link of links) {
    const amount = round2(Math.abs(Number(link.amount) || 0));
    if (!link.originId || amount <= 0) continue;
    const same = merged.find((other) => other.originId === link.originId);
    if (same) same.amount = round2(same.amount + amount);
    else merged.push({ originId: link.originId, amount });
  }
  let left = round2(Math.max(0, total));
  return merged
    .map((link) => {
      const amount = round2(Math.min(link.amount, left));
      left = round2(left - amount);
      return { ...link, amount };
    })
    .filter((link) => link.amount > 0);
}

/** How much of an incoming payment is linked to this outgoing booking. */
export function linkedAmount(tx: Transaction, originId: string): number {
  if (tx.excluded) return 0;
  return paybackLinks(tx).find((link) => link.originId === originId)?.amount ?? 0;
}

/** How much of an incoming payment is linked to any outgoing booking. */
export function linkedTotal(tx: Transaction): number {
  if (tx.excluded) return 0;
  return round2(paybackLinks(tx).reduce((sum, link) => sum + link.amount, 0));
}

/** Part of an incoming payment not linked to anything yet. */
export function unlinkedRest(tx: Transaction): number {
  if (tx.amount <= 0) return 0;
  // Split up, only the Paid back / Reimbursed parts need linking; the other parts are tagged already.
  const base = tx.splits.length
    ? tx.splits.filter((line) => PAYBACK_CATEGORIES.has(line.categoryId)).reduce((sum, line) => sum + Math.abs(line.amount), 0)
    : tx.amount;
  return round2(Math.max(0, base - linkedTotal(tx)));
}

export function isLinkedTo(tx: Transaction, originId: string): boolean {
  return paybackLinks(tx).some((link) => link.originId === originId);
}

/**
 * Split an incoming payment over open bookings, oldest first, each up to what is
 * still open. Whatever is left stays unlinked.
 */
export function allocateRepayment(amount: number, open: LoanOriginStatus[]): LoanLink[] {
  let left = round2(amount);
  const links: LoanLink[] = [];
  const oldestFirst = [...open].sort((a, b) =>
    (a.origin.valueDate || a.origin.bookingDate).localeCompare(b.origin.valueDate || b.origin.bookingDate),
  );
  for (const status of oldestFirst) {
    if (left <= 0) break;
    const take = round2(Math.min(left, status.outstanding > 0 ? status.outstanding : left));
    if (take <= 0) continue;
    links.push({ originId: status.origin.id, amount: take });
    left = round2(left - take);
  }
  return links;
}

const LENT_PURPOSE = /\b(loan|lending|lend)\b/i;
const REPAID_PURPOSE = /\b(payback|pay back|repay|loan amount|remaining amount|second half)\b/i;
const NOT_A_LOAN = /\b(badminton|splitwise|chatgpt|chat gpt|uno|danke|sim bill)\b/i;

export function looksLikeLoanOut(tx: Pick<Transaction, "amount" | "purpose" | "bookingText" | "counterparty">): boolean {
  if (tx.amount >= 0) return false;
  const hay = `${tx.purpose || ""} ${tx.bookingText || ""} ${tx.counterparty || ""}`;
  if (NOT_A_LOAN.test(hay) || /\b(wohnungsgesellschaft|wohnbau|miete)\b/i.test(hay)) return false;
  return LENT_PURPOSE.test(hay);
}

export function looksLikeLoanIn(tx: Pick<Transaction, "amount" | "purpose" | "bookingText">): boolean {
  if (tx.amount <= 0) return false;
  if (NOT_A_LOAN.test(tx.purpose || "")) return false;
  return REPAID_PURPOSE.test(`${tx.purpose || ""} ${tx.bookingText || ""}`);
}

export function repairLoanPatch(
  tx: Transaction,
  _personHasLent: boolean,
): Partial<Transaction> | null {
  if (tx.loanOriginId || tx.splits.length) return null;
  if (NOT_A_LOAN.test(tx.purpose) && (tx.categoryId === "loan_out" || tx.categoryId === "loan_in")) {
    return {
      categoryId: tx.amount > 0 ? "reimbursement" : "miscellaneous",
      loanDirection: null,
      loanOriginId: null,
      reimburseAmount: 0,
    };
  }
  if (!tx.categoryId && looksLikeLoanOut(tx)) {
    return { categoryId: "loan_out", loanDirection: "lent", loanOriginId: null, reimburseAmount: Math.abs(tx.amount) };
  }
  return null;
}

/** How much of an outgoing booking is to be reimbursed. */
export function lentPortion(tx: Transaction): number {
  if (tx.excluded || tx.amount >= 0) return 0;
  return round2(Math.min(Math.max(0, tx.reimburseAmount || 0), Math.abs(tx.amount)));
}

function personLentPortion(tx: Transaction): number {
  return originKind(tx) === "lent" ? lentPortion(tx) : 0;
}

/** The linked part of an incoming payment, over all the bookings it pays back. */
export function repaidPortion(tx: Transaction): number {
  if (tx.excluded || tx.amount <= 0) return 0;
  return linkedTotal(tx);
}

/** Received paybacks per outgoing booking id. */
export function paybacksByOrigin(ledger: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const tx of ledger) {
    if (tx.excluded || tx.amount <= 0) continue;
    for (const link of paybackLinks(tx)) {
      map.set(link.originId, round2((map.get(link.originId) ?? 0) + link.amount));
    }
  }
  return map;
}

export function isLoanOrigin(tx: Transaction): boolean {
  return lentPortion(tx) > 0;
}

export function loanOriginStatus(origin: Transaction, ledger: Transaction[]): LoanOriginStatus {
  const installments = ledger
    .filter((tx) => isLinkedTo(tx, origin.id))
    .sort((a, b) => (a.valueDate || a.bookingDate).localeCompare(b.valueDate || b.bookingDate) || a.id.localeCompare(b.id));
  const lent = lentPortion(origin);
  const repaid = round2(installments.reduce((sum, tx) => sum + linkedAmount(tx, origin.id), 0));
  const outstanding = round2(Math.max(0, lent - repaid));
  return {
    origin,
    lent,
    repaid,
    outstanding,
    settled: lent > 0 && outstanding <= 0.005,
    installments,
  };
}

export function allLoanOrigins(ledger: Transaction[]): Transaction[] {
  return ledger
    .filter(isLoanOrigin)
    .sort((a, b) => (a.valueDate || a.bookingDate).localeCompare(b.valueDate || b.bookingDate) || a.id.localeCompare(b.id));
}

export function matchingOpenOrigins(
  row: Pick<Transaction, "counterparty" | "iban" | "id">,
  people: Person[] = [],
  ledger: Transaction[],
): LoanOriginStatus[] {
  return allLoanOrigins(ledger)
    .filter((origin) => origin.id !== row.id)
    .map((origin) => loanOriginStatus(origin, ledger))
    .filter((status) => status.outstanding > 0.005 && originMatchesIncoming(status.origin, row, people));
}

/** All still-open lent bookings — for manually attaching a return. Matching names first. */
/** How far apart a payback and the booking it pays back may be booked, when the payback comes first. */
const EARLY_RETURN_DAYS = 30;

export function openOriginsForAttach(
  row: Pick<Transaction, "counterparty" | "iban" | "id"> & Partial<Pick<Transaction, "valueDate" | "bookingDate">>,
  people: Person[] = [],
  ledger: Transaction[],
  kind?: OriginKind,
  includeClosed = false,
): LoanOriginStatus[] {
  const matchingIds = new Set(matchingOpenOrigins(row, people, ledger).map((hit) => hit.origin.id));
  const rowDate = row.valueDate || row.bookingDate || "";
  // Money sometimes comes back before the loan or purchase is booked: allow the same 30 days either way.
  const latest = rowDate ? shiftDays(rowDate, EARLY_RETURN_DAYS) : "";
  return allLoanOrigins(ledger)
    .filter((origin) => origin.id !== row.id)
    .filter((origin) => !kind || originKind(origin) === kind)
    .filter((origin) => {
      const date = origin.valueDate || origin.bookingDate || "";
      return !latest || !date || date <= latest;
    })
    .map((origin) => loanOriginStatus(origin, ledger))
    .filter((status) => status.outstanding > 0.005 || (includeClosed && acceptsLateReimbursement(status)))
    .sort((a, b) => {
      const am = matchingIds.has(a.origin.id) ? 0 : 1;
      const bm = matchingIds.has(b.origin.id) ? 0 : 1;
      if (am !== bm) return am - bm;
      return (b.origin.valueDate || b.origin.bookingDate).localeCompare(a.origin.valueDate || a.origin.bookingDate);
    });
}

/** A closed reimbursement can still take a late refund, up to the booking amount. */
export function acceptsLateReimbursement(status: LoanOriginStatus): boolean {
  return originKind(status.origin) === "back" && status.repaid < Math.abs(status.origin.amount) - 0.005;
}

/** Reimburse amount after linking `incoming` — a closed booking grows to cover a late refund. */
export function reimburseAfterLink(
  origin: Transaction,
  incoming: Transaction,
  ledger: Transaction[],
  amount = Math.abs(incoming.amount),
): number {
  const received = ledger
    .filter((tx) => tx.id !== incoming.id)
    .reduce((sum, tx) => sum + linkedAmount(tx, origin.id), 0);
  const next = round2(Math.min(Math.abs(origin.amount), received + amount));
  return Math.max(origin.reimburseAmount, next);
}

/** Incoming bookings you can attach as returns for this lent origin. */
/** Money handed over to pass on can arrive before the payment it covers. */

export function candidateReturnBookings(origin: Transaction, ledger: Transaction[]): Transaction[] {
  const originDate = origin.valueDate || origin.bookingDate || "";
  const earliest = originDate ? shiftDays(originDate, -EARLY_RETURN_DAYS) : "";
  return ledger
    .filter((tx) => {
      if (tx.id === origin.id || tx.excluded || tx.amount <= 0) return false;
      if (isLinkedTo(tx, origin.id) || unlinkedRest(tx) <= 0.005) return false;
      const date = tx.valueDate || tx.bookingDate || "";
      if (earliest && date && date < earliest) return false;
      return true;
    })
    .sort((a, b) => {
      const aMatch = originMatchesIncoming(origin, a, []) ? 0 : 1;
      const bMatch = originMatchesIncoming(origin, b, []) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return (b.valueDate || b.bookingDate).localeCompare(a.valueDate || a.bookingDate);
    });
}

/** Category a linked incoming booking gets: Paid back for loans, Reimbursed for everything else. */
export function paybackCategory(origin: Transaction): string {
  return originKind(origin) === "lent" ? "loan_in" : "reimbursement";
}

export const PAYBACK_CATEGORIES = new Set(["loan_in", "reimbursement"]);

export function attachReturnPatch(origin: Transaction): Partial<Transaction> {
  return {
    loanOriginId: origin.id,
    categoryId: paybackCategory(origin),
    loanDirection: "repaid",
    loanPersonId: originKind(origin) === "lent" ? origin.loanPersonId : null,
    splits: [],
  };
}

/** Link an incoming payment to several bookings at once. The first one sets its category. */
export function linkPaybackPatch(links: LoanLink[], ledger: Transaction[]): Partial<Transaction> {
  const first = ledger.find((tx) => tx.id === links[0]?.originId);
  if (!first) return { loanLinks: [], loanOriginId: null };
  return {
    ...attachReturnPatch(first),
    loanLinks: links,
  };
}

/** Add one more booking to what an incoming payment pays back. */
export function addLinkPatch(incoming: Transaction, origin: Transaction, amount: number, ledger: Transaction[]): Partial<Transaction> {
  const links = [...paybackLinks(incoming).filter((link) => link.originId !== origin.id), { originId: origin.id, amount }];
  return linkPaybackPatch(links, ledger);
}

export function detachReturnPatch(tx: Transaction): Partial<Transaction> {
  return {
    loanOriginId: null,
    loanLinks: [],
    loanDirection: null,
    categoryId: tx.splits.length || !PAYBACK_CATEGORIES.has(tx.categoryId ?? "") ? tx.categoryId : null,
  };
}

/** Unlink one booking; the payment stays linked to the others. */
export function unlinkPatch(tx: Transaction, originId: string, ledger: Transaction[]): Partial<Transaction> {
  const rest = paybackLinks(tx).filter((link) => link.originId !== originId);
  return rest.length ? linkPaybackPatch(rest, ledger) : detachReturnPatch(tx);
}

/** Incoming money that looks like it pays back a pending booking of this kind (or any kind). */
export function isWaitingToAttach(tx: Transaction, ledger: Transaction[], people: Person[], kind?: OriginKind): boolean {
  if (tx.amount <= 0 || tx.excluded || paybackLinks(tx).length || tx.splits.length) return false;
  if (tx.categoryId) {
    if (tx.categoryId === "loan_in") {
      if (kind === "back") return false;
      kind = "lent";
    } else if (tx.categoryId === "reimbursement") {
      if (kind === "lent") return false;
      kind = "back";
    } else {
      return false;
    }
  }
  return openOriginsForAttach(tx, people, ledger, kind).length > 0;
}

export function isOpenLoan(tx: Transaction, ledger: Transaction[], kind?: OriginKind): boolean {
  if (!isLoanOrigin(tx)) return false;
  if (kind && originKind(tx) !== kind) return false;
  return loanOriginStatus(tx, ledger).outstanding > 0.005;
}

export function categoryPatch(categoryId: string | null): Partial<Transaction> {
  if (categoryId === "loan_out") {
    return { categoryId, splits: [], loanOriginId: null };
  }
  if (categoryId === "loan_in" || categoryId === "reimbursement") {
    return { categoryId, splits: [] };
  }
  return { categoryId, splits: [], loanOriginId: null, loanPersonId: null };
}

export function reimbursePatch(amount: number): Partial<Transaction> {
  return { reimburseAmount: Math.max(0, round2(amount)) };
}

export function splitLoanPatch(
  tx: Transaction,
  splits: Transaction["splits"],
  loanPersonId: string | null,
): Partial<Transaction> {
  const lentLines = splits.filter((line) => line.categoryId === "loan_out");
  const firstPerson = lentLines.find((line) => line.personId)?.personId ?? null;
  return {
    splits: splits.map((line) => (line.categoryId === "loan_out" ? line : { ...line, personId: undefined })),
    categoryId: null,
    ...(tx.amount < 0 ? { loanOriginId: null } : {}),
    loanPersonId: lentLines.length ? firstPerson ?? loanPersonId : null,
  };
}

/** People a lent booking is owed by: each lent split part's person, or the booking's person. */
export function originPeople(origin: Pick<Transaction, "loanPersonId" | "splits">): string[] {
  const ids = new Set<string>();
  for (const line of origin.splits) {
    if (line.categoryId !== "loan_out") continue;
    const id = line.personId || origin.loanPersonId;
    if (id) ids.add(id);
  }
  if (!ids.size && origin.loanPersonId) ids.add(origin.loanPersonId);
  return [...ids];
}

/** How much of a lent booking this person owes. */
export function personShare(origin: Transaction, person: Person): number {
  const total = personLentPortion(origin);
  if (total <= 0) return 0;
  const lentLines = origin.splits.filter((line) => line.categoryId === "loan_out");
  if (lentLines.some((line) => line.personId)) {
    const lineTotal = lentLines.reduce((sum, line) => sum + Math.abs(line.amount), 0);
    const mine = lentLines
      .filter((line) => (line.personId || origin.loanPersonId) === person.id)
      .reduce((sum, line) => sum + Math.abs(line.amount), 0);
    // reimburseAmount may have been lowered by hand: scale every part the same way.
    return lineTotal > 0 ? round2((mine / lineTotal) * total) : 0;
  }
  return origin.loanPersonId === person.id || belongsToPerson(origin, person) ? total : 0;
}

export function belongsToPerson(
  tx: Pick<Transaction, "loanPersonId" | "counterparty" | "iban">,
  person: Person,
): boolean {
  if (tx.loanPersonId === person.id) return true;
  const name = (tx.counterparty || "").toLowerCase();
  const iban = (tx.iban || "").replace(/\s/g, "").toUpperCase();
  if (iban && (person.ibans || []).some((own) => own.replace(/\s/g, "").toUpperCase() === iban)) return true;
  return (person.aliases || []).some((alias) => name.includes(alias.toLowerCase()));
}

export function originMatchesIncoming(
  origin: Pick<Transaction, "loanPersonId" | "counterparty" | "iban"> & { splits?: Transaction["splits"] },
  incoming: Pick<Transaction, "counterparty" | "iban">,
  people: Person[] = [],
): boolean {
  const owedBy = originPeople({ loanPersonId: origin.loanPersonId, splits: origin.splits ?? [] });
  if (owedBy.length) {
    return owedBy.some((id) => {
      const person = people.find((p) => p.id === id);
      return person ? belongsToPerson({ ...incoming, loanPersonId: null }, person) : false;
    });
  }
  const originIban = (origin.iban || "").replace(/\s/g, "").toUpperCase();
  const incomingIban = (incoming.iban || "").replace(/\s/g, "").toUpperCase();
  if (originIban && incomingIban && originIban === incomingIban) return true;
  return namesOverlap(origin.counterparty || "", incoming.counterparty || "");
}

export function buildLending(people: Person[], transactions: Transaction[]): LendingRow[] {
  const origins = allLoanOrigins(transactions);
  const paybacks = transactions.filter((tx) => tx.amount > 0 && !tx.excluded && paybackLinks(tx).length);
  return people
    .map((person) => {
      const mine = origins
        .map((origin) => ({ origin, share: personShare(origin, person) }))
        .filter((row) => row.share > 0);
      const repaidLines: LendingLine[] = [];
      for (const { origin } of mine) {
        // With several people on one booking, a repayment counts for whoever sent it.
        const shared = originPeople(origin).length > 1;
        for (const tx of paybacks) {
          const amount = linkedAmount(tx, origin.id);
          if (amount <= 0) continue;
          if (shared && !(tx.loanPersonId === person.id || belongsToPerson({ ...tx, loanPersonId: null }, person))) continue;
          repaidLines.push(line(tx, "repaid", amount));
        }
      }
      const lines: LendingLine[] = [
        ...mine.map(({ origin, share }) => line(origin, "lent", share)),
        ...mergeLines(repaidLines),
      ].sort((a, b) => a.date.localeCompare(b.date) || (a.direction === "lent" ? -1 : 1));
      const lent = round2(mine.reduce((sum, row) => sum + row.share, 0));
      const repaid = round2(repaidLines.reduce((sum, row) => sum + row.amount, 0));
      return {
        person,
        lent,
        repaid,
        outstanding: round2(lent - repaid),
        lines,
      };
    })
    .filter((row) => row.lent > 0)
    .sort((a, b) => b.outstanding - a.outstanding);
}

/** One line per repayment, even when it pays back several of this person's loans. */
function mergeLines(lines: LendingLine[]): LendingLine[] {
  const out: LendingLine[] = [];
  for (const row of lines) {
    const same = out.find((other) => other.id === row.id);
    if (same) same.amount = round2(same.amount + row.amount);
    else out.push({ ...row });
  }
  return out;
}

function namesOverlap(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left || !right) return false;
  if (left.includes(right) || right.includes(left)) return true;
  const tokens = (value: string) => value.split(/\s+/).filter((part) => part.length > 3);
  const shorter = tokens(left).length <= tokens(right).length ? tokens(left) : tokens(right);
  const longer = new Set(tokens(left).length <= tokens(right).length ? tokens(right) : tokens(left));
  return shorter.length > 0 && shorter.every((part) => longer.has(part));
}

function line(tx: Transaction, direction: "lent" | "repaid", amount: number): LendingLine {
  return {
    id: tx.id,
    date: tx.valueDate || tx.bookingDate,
    amount,
    direction,
    purpose: tx.purpose || tx.bookingText,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function shiftDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
