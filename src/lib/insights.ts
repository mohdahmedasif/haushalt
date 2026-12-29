import { formatEur, round2 } from "./money";
import { firstBookedMonth, monthKey, monthsBetween } from "./dates";
import type { Category, Transaction } from "../types";

/** Trade Republic BIC prefix — used only to flag possible investment transfers for review. */
const TRADE_REPUBLIC_BIC = "TRBKDEBB";

export type InsightSeverity = "info" | "watch" | "ok";

export interface InsightNote {
  id: string;
  severity: InsightSeverity;
  title: string;
  body: string;
}

export interface InsightLine {
  id: string;
  date: string;
  month: string;
  payee: string;
  purpose: string;
  amount: number;
  categoryId: string | null;
  label?: string;
}

export interface AssessmentRefund {
  assessmentYear: number | null;
  paidOn: string;
  amount: number;
  finanzamt: string;
  taxId: string | null;
  transactionId: string;
}

export interface InsightsReport {
  year: number;
  disclaimer: string;
  tax: {
    filingFees: number;
    filingRefunds: number;
    filingNet: number;
    returnsReceived: number;
    netAfterFees: number;
    byAssessment: AssessmentRefund[];
    taxfix: InsightLine[];
    refunds: InsightLine[];
    calendar: { when: string; title: string; detail: string }[];
  };
  investment: {
    monthlyBudget: number;
    yearBudget: number;
    monthsElapsed: number;
    paceTarget: number;
    spentYtd: number;
    vsPace: number;
    vsYearBudget: number;
    savingsYtd: number;
    months: { month: string; spent: number; budget: number }[];
    booked: InsightLine[];
    possibleTradeRepublic: InsightLine[];
  };
  notes: InsightNote[];
}

const DISCLAIMER =
  "This screen reads your bank ledger only. It is not tax, investment, or legal advice. German tax rules change; a Steuerberater or Finanzamt can confirm what applies to you.";

export function buildInsights(
  year: number,
  transactions: Transaction[],
  categories: Category[],
  now = new Date(),
): InsightsReport {
  const inYear = transactions.filter((tx) => yearOf(tx) === year && !tx.excluded);
  const investmentCat = categories.find((c) => c.id === "investment");
  const monthlyBudget = investmentCat?.budget ?? 0;
  const yearBudget = round2(monthlyBudget * 12);
  const monthsElapsed = monthsElapsedInYear(year, now, transactions);
  const paceTarget = round2(monthlyBudget * monthsElapsed);

  const taxfixAll = inYear.filter(isTaxfix);
  const taxfixOut = taxfixAll.filter((tx) => tx.amount < 0);
  const taxfixIn = taxfixAll.filter((tx) => tx.amount > 0);
  const filingFees = round2(sumAbs(taxfixOut));
  const filingRefunds = round2(sumAmt(taxfixIn));
  const filingNet = round2(filingFees - filingRefunds);

  const refundTx = inYear.filter(isFinanzamtRefund);
  const returnsReceived = round2(sumAmt(refundTx));
  const byAssessment = mergeAssessments(refundTx);

  const bookedInvest = inYear.filter((tx) => categoryHits(tx, "investment") && tx.amount < 0);
  const spentYtd = round2(sumAbs(bookedInvest));
  const savingsYtd = round2(sumAbs(inYear.filter((tx) => categoryHits(tx, "savings") && tx.amount < 0)));

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const spent = round2(
      sumAbs(bookedInvest.filter((tx) => (tx.month || monthKey(tx.valueDate || tx.bookingDate)) === month)),
    );
    return { month, spent, budget: monthlyBudget };
  });

  const possibleTradeRepublic = inYear
    .filter((tx) => tx.amount < 0 && isTradeRepublic(tx) && !categoryHits(tx, "investment"))
    .map((tx) => toLine(tx, "Trade Republic BIC — review, do not auto-tag"));

  const notes = buildNotes({
    year,
    monthsElapsed,
    spentYtd,
    paceTarget,
    monthlyBudget,
    filingNet,
    returnsReceived,
    byAssessment,
    possibleTradeRepublic,
    inYear,
  });

  return {
    year,
    disclaimer: DISCLAIMER,
    tax: {
      filingFees,
      filingRefunds,
      filingNet,
      returnsReceived,
      netAfterFees: round2(returnsReceived - filingNet),
      byAssessment,
      taxfix: taxfixAll.map((tx) => toLine(tx, tx.amount < 0 ? "Taxfix fee" : "Taxfix refund")),
      refunds: refundTx.map((tx) => toLine(tx, assessmentLabel(tx))),
      calendar: taxCalendar(year, byAssessment, taxfixAll.length > 0, now),
    },
    investment: {
      monthlyBudget,
      yearBudget,
      monthsElapsed,
      paceTarget,
      spentYtd,
      vsPace: round2(spentYtd - paceTarget),
      vsYearBudget: round2(spentYtd - yearBudget),
      savingsYtd,
      months,
      booked: bookedInvest.map((tx) => toLine(tx)),
      possibleTradeRepublic,
    },
    notes,
  };
}

function isTradeRepublic(tx: Pick<Transaction, "iban" | "bic">): boolean {
  const bic = tx.bic.replace(/\s/g, "").toUpperCase();
  return bic.startsWith(TRADE_REPUBLIC_BIC);
}

function extractAssessmentYear(purpose: string): number | null {
  const m = purpose.match(/EST[- ]?VERANL\.?\s*(\d{2,4})/i);
  if (!m) return null;
  let y = Number(m[1]);
  if (y < 100) y += 2000;
  return y;
}

function extractSteuernummer(purpose: string): string | null {
  const m = purpose.match(/(\d{3}\/\d{3}\/\d{5})/);
  return m?.[1] ?? null;
}

function isTaxfix(tx: Transaction): boolean {
  return /taxfix/i.test(tx.counterparty) || /taxfix/i.test(tx.purpose);
}

function isFinanzamtRefund(tx: Transaction): boolean {
  if (tx.amount <= 0) return false;
  if (tx.categoryId === "tax_refund" || tx.categoryId === "tax_return") return true;
  const blob = `${tx.counterparty} ${tx.purpose} ${tx.bookingText}`;
  return /finanz(amt|kasse)/i.test(blob) || /EST[- ]?VERANL/i.test(blob);
}

function categoryHits(tx: Transaction, categoryId: string): boolean {
  if (tx.splits.some((s) => s.categoryId === categoryId)) return true;
  return tx.categoryId === categoryId;
}

function yearOf(tx: Transaction): number {
  const iso = tx.valueDate || tx.bookingDate || tx.month;
  const y = Number((iso || "").slice(0, 4));
  return Number.isFinite(y) ? y : 0;
}

/** Months of this year so far, not counting any from before the books began. */
function monthsElapsedInYear(year: number, now: Date, transactions: Transaction[]): number {
  const first = firstBookedMonth(transactions);
  if (!first || now.getFullYear() < year) return 0;
  const start = first > `${year}-01` ? first : `${year}-01`;
  const end = now.getFullYear() > year ? `${year}-12` : `${year}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return monthsBetween(start, end).length;
}

function mergeAssessments(rows: Transaction[]): AssessmentRefund[] {
  const map = new Map<string, AssessmentRefund>();
  for (const tx of rows) {
    const assessmentYear = extractAssessmentYear(tx.purpose);
    const taxId = extractSteuernummer(tx.purpose);
    const key = `${assessmentYear ?? "unknown"}|${taxId ?? tx.counterparty}`;
    const current = map.get(key);
    if (current) {
      current.amount = round2(current.amount + tx.amount);
      if (tx.valueDate > current.paidOn) current.paidOn = tx.valueDate;
    } else {
      map.set(key, {
        assessmentYear,
        paidOn: tx.valueDate || tx.bookingDate,
        amount: round2(tx.amount),
        finanzamt: tx.counterparty,
        taxId,
        transactionId: tx.id,
      });
    }
  }
  return [...map.values()].sort((a, b) => (a.assessmentYear ?? 0) - (b.assessmentYear ?? 0));
}

function assessmentLabel(tx: Transaction): string {
  const y = extractAssessmentYear(tx.purpose);
  return y ? `Einkommensteuer ${y}` : "Finanzamt refund";
}

function taxCalendar(
  year: number,
  assessments: AssessmentRefund[],
  usedTaxfix: boolean,
  now: Date,
): { when: string; title: string; detail: string }[] {
  const items: { when: string; title: string; detail: string }[] = [];
  const selfDeadline = `${year + 1}-07-31`;
  const advisorDeadline = `${year + 2}-04-30`;
  const assessed = assessments.some((a) => a.assessmentYear === year);

  items.push({
    when: selfDeadline,
    title: `Self-filed return for ${year}`,
    detail: assessed
      ? `Finanzamt already paid out an assessment that looks like year ${year}. Deadline is informational.`
      : `Usual employee deadline if you file yourself (Elster / Taxfix): 31 July ${year + 1}.`,
  });
  items.push({
    when: advisorDeadline,
    title: `Return for ${year} with a tax advisor`,
    detail: `If a Steuerberater files for you, the usual deadline is 30 April ${year + 2}.`,
  });
  if (usedTaxfix) {
    items.push({
      when: monthKey(now.toISOString()),
      title: "Taxfix on this account",
      detail: "Fees and refunds from Taxfix are listed above. Keep the Elster / Taxfix PDF with the year they belong to.",
    });
  }
  for (const row of assessments) {
    if (!row.assessmentYear) continue;
    items.push({
      when: row.paidOn,
      title: `Assessment ${row.assessmentYear} paid out`,
      detail: `${row.finanzamt}${row.taxId ? ` · ${row.taxId}` : ""} arrived ${row.paidOn}.`,
    });
  }
  return items.sort((a, b) => a.when.localeCompare(b.when));
}

function buildNotes(input: {
  year: number;
  monthsElapsed: number;
  spentYtd: number;
  paceTarget: number;
  monthlyBudget: number;
  filingNet: number;
  returnsReceived: number;
  byAssessment: AssessmentRefund[];
  possibleTradeRepublic: InsightLine[];
  inYear: Transaction[];
}): InsightNote[] {
  if (!input.inYear.length) return [];
  const notes: InsightNote[] = [];
  const add = (id: string, severity: InsightSeverity, title: string, body: string) =>
    notes.push({ id, severity, title, body });

  const gap = round2(input.paceTarget - input.spentYtd);
  if (input.monthsElapsed > 0 && input.monthlyBudget > 0) {
    const booked = `${formatEur(input.spentYtd)} put in over ${input.monthsElapsed} month${input.monthsElapsed === 1 ? "" : "s"}. Your budget is ${formatEur(input.monthlyBudget)} a month.`;
    if (gap >= 1) add("invest-behind", "watch", `Investing is ${formatEur(gap)} behind your budget`, booked);
    else if (gap <= -1) add("invest-ahead", "ok", `Investing is ${formatEur(-gap)} ahead of your budget`, booked);
    else add("invest-on-pace", "ok", "Investing is on budget", booked);
  }

  const possible = input.possibleTradeRepublic;
  if (possible.length) {
    const sum = round2(possible.reduce((total, line) => total + Math.abs(line.amount), 0));
    add(
      "tr-review",
      "watch",
      `${possible.length} Trade Republic transfer${possible.length === 1 ? " is" : "s are"} not tagged Investment`,
      `${formatEur(sum)} in total. Tag them in Bookings if they are investments.`,
    );
  }

  if (input.returnsReceived > 0) {
    const years = [...new Set(input.byAssessment.map((a) => a.assessmentYear).filter((y) => y != null))].join(", ");
    const fees = input.filingNet > 0 ? `${formatEur(input.returnsReceived - input.filingNet)} after Taxfix fees. ` : "";
    add(
      "tax-refund",
      "ok",
      `${formatEur(input.returnsReceived)} tax refund in ${input.year}`,
      `${fees}${years ? `For tax year ${years}.` : ""}`.trim(),
    );
  } else if (input.filingNet > 0) {
    add(
      "taxfix-only",
      "info",
      `No tax refund yet in ${input.year}`,
      `You paid Taxfix ${formatEur(input.filingNet)}. The refund often arrives months later.`,
    );
  }

  const ramp = input.inYear.filter((tx) => /revolut ramp/i.test(tx.counterparty));
  if (ramp.length) {
    add(
      "crypto-ramp",
      "watch",
      `${formatEur(sumAbs(ramp))} went into crypto`,
      "Bought through Revolut Ramp. Keep the receipts, because crypto is taxed differently from ETFs.",
    );
  }

  const spentOn = (id: string) => round2(sumAbs(input.inYear.filter((tx) => categoryHits(tx, id) && tx.amount < 0)));
  const education = spentOn("education");
  if (education > 50) {
    add("education", "info", `${formatEur(education)} spent on education`, "Keep the invoices, it may be tax deductible.");
  }
  const donations = spentOn("donation");
  if (donations > 0) {
    add("donation", "info", `${formatEur(donations)} donated`, "Keep the receipts, it may be tax deductible.");
  }

  return notes;
}

function toLine(tx: Transaction, label?: string): InsightLine {
  return {
    id: tx.id,
    date: tx.valueDate || tx.bookingDate,
    month: tx.month || monthKey(tx.valueDate || tx.bookingDate),
    payee: tx.counterparty || tx.bookingText,
    purpose: tx.purpose,
    amount: tx.amount,
    categoryId: tx.categoryId,
    label,
  };
}

function sumAbs(rows: Transaction[]): number {
  return rows.reduce((s, tx) => s + Math.abs(tx.amount), 0);
}

function sumAmt(rows: Transaction[]): number {
  return rows.reduce((s, tx) => s + tx.amount, 0);
}
