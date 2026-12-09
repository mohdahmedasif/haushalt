import type { ImportPreviewRow, ParsedRow, Person, Transaction } from "../src/types.ts";

let seq = 0;

/** A made-up booking. Every field can be overridden. */
export function tx(over: Partial<Transaction> = {}): Transaction {
  seq += 1;
  const date = over.valueDate ?? over.bookingDate ?? "2026-01-15";
  return {
    id: over.id ?? `tx-${seq}`,
    fingerprint: `fp-${seq}`,
    accountIban: "DE00000000000000000000",
    bookingDate: date,
    valueDate: date,
    month: date.slice(0, 7),
    bookingText: "",
    purpose: "",
    counterparty: "",
    iban: "",
    bic: "",
    amount: -10,
    currency: "EUR",
    endToEndRef: "",
    mandateRef: "",
    creditorId: "",
    info: "",
    categoryId: null,
    splits: [],
    spreadMonths: 1,
    spreadStart: null,
    excluded: false,
    notes: "",
    loanPersonId: null,
    loanDirection: null,
    reimburseAmount: 0,
    loanOriginId: null,
    loanLinks: [],
    importId: null,
    source: "bank",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

export function person(id: string, name: string): Person {
  return { id, name, role: "borrower", aliases: [name], ibans: [], notes: "" };
}

export function previewRow(bookingDate: string): ImportPreviewRow {
  const row: ParsedRow = {
    accountIban: "DE00000000000000000000",
    bookingDate,
    valueDate: bookingDate,
    bookingText: "",
    purpose: "",
    counterparty: "",
    iban: "",
    bic: "",
    amount: -1,
    currency: "EUR",
    endToEndRef: "",
    mandateRef: "",
    creditorId: "",
    info: "",
    fingerprint: bookingDate,
    rawLine: "",
  };
  return { row, status: "new" };
}
