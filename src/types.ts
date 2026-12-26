/** savings: money put aside (investments, savings plans). Not spending, but not left over either. */
export type CategoryKind = "expense" | "income" | "savings" | "transfer";

export type PersonRole = "self" | "spouse" | "family" | "borrower" | "merchant";

export type ViewId =
  | "overview"
  | "cash"
  | "gold"
  | "transactions"
  | "people"
  | "refunds"
  | "import"
  | "budgets"
  | "rules"
  | "contracts"
  | "report"
  | "settings";

export type Profile = { id: string; name: string };

export type AiStatus = {
  hasKey: boolean;
  /** Last four characters of the saved key. */
  keyHint: string | null;
  /** A key is stored but this install cannot decrypt it. */
  unreadable: boolean;
  model: string | null;
};

export type CashMovementType = "opening" | "atm_in" | "cash_in" | "cash_out" | "bank_out";

export type GoldForm = "bar" | "coin" | "jewelry" | "other";

export interface GoldPiece {
  id: string;
  grams: number;
  purity: string;
  form: GoldForm;
  note: string;
}

/** Market price of fine gold. */
export interface GoldPrice {
  /** Euros per gram of 999.9 gold. */
  perGram: number;
  asOf: string;
}

export interface GoldLot {
  id: string;
  purchasedAt: string;
  grams: number;
  purity: string;
  form: GoldForm;
  dealer: string;
  invoiceRef: string;
  totalPaid: number;
  pricePerGram: number;
  note: string;
  pieces: GoldPiece[];
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  budget: number;
  color: string;
  sort: number;
  /** Exclude from income/expense totals (internal transfers, ignored rows). */
  excludeFromBudget: boolean;
  /** Include this category as a row on the year report sheet. */
  showInReport: boolean;
  /** Date of the latest booking in this category, null if never used. Set by the API. */
  lastUsed?: string | null;
}

export interface CategoryRule {
  id: string;
  priority: number;
  categoryId: string;
  field: "counterparty" | "iban" | "purpose" | "bookingText";
  match: "contains" | "equals";
  value: string;
  note?: string;
  learned: boolean;
}

export interface SplitLine {
  id: string;
  categoryId: string;
  amount: number;
  note?: string;
  /** Lent Out parts: who owes this part. */
  personId?: string | null;
}

/** Part of an incoming payment that pays back one outgoing booking. */
export interface LoanLink {
  originId: string;
  amount: number;
}

export interface Transaction {
  id: string;
  fingerprint: string;
  accountIban: string;
  bookingDate: string;
  valueDate: string;
  month: string;
  bookingText: string;
  purpose: string;
  counterparty: string;
  iban: string;
  bic: string;
  amount: number;
  currency: string;
  endToEndRef: string;
  mandateRef: string;
  creditorId: string;
  info: string;
  categoryId: string | null;
  splits: SplitLine[];
  /** Spread a yearly/quarterly bill across N months starting at spreadStart. */
  spreadMonths: number;
  spreadStart: string | null;
  excluded: boolean;
  notes: string;
  loanPersonId: string | null;
  loanDirection: "lent" | "repaid" | null;
  /** Outgoing only: how much of this booking someone pays back (refund, employer, person). 0 = all mine. */
  reimburseAmount: number;
  /** Incoming payback: the first outgoing booking it pays back (kept in step with loanLinks). */
  loanOriginId: string | null;
  /** Incoming payback: every outgoing booking it pays back, and how much of it goes to each. */
  loanLinks: LoanLink[];
  importId: string | null;
  /** "old": lent before the books began, so it never touches balances or monthly totals. */
  source: "bank" | "cash" | "old";
  createdAt: string;
}

export interface CashMovement {
  id: string;
  type: CashMovementType;
  amount: number;
  date: string;
  month: string;
  categoryId: string | null;
  note: string;
  transactionId: string | null;
  createdAt: string;
}

export interface Person {
  id: string;
  name: string;
  role: PersonRole;
  aliases: string[];
  ibans: string[];
  notes: string;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  importedAt: string;
  added: number;
  duplicates: number;
  skipped: number;
}

export interface AppSettings {
  monthBasis: "valueDate" | "bookingDate";
  skipZeroAmount: boolean;
  openingBalance: number | null;
  openingBalanceDate: string | null;
  onboarded: boolean;
  bankBalance: number | null;
  bankBalanceAsOf: string | null;
}

export interface AccountState {
  bankBalance: number;
  bankBalanceAsOf: string | null;
  cashOnHand: number;
  openingBalance: number;
  openingBalanceDate: string | null;
  onboarded: boolean;
}

export interface ParsedRow {
  accountIban: string;
  bookingDate: string;
  valueDate: string;
  bookingText: string;
  purpose: string;
  counterparty: string;
  iban: string;
  bic: string;
  amount: number;
  currency: string;
  endToEndRef: string;
  mandateRef: string;
  creditorId: string;
  info: string;
  fingerprint: string;
  rawLine: string;
}

export interface ImportPreviewRow {
  row: ParsedRow;
  status: "new" | "duplicate" | "soft" | "skip";
  existingId?: string;
  reason?: string;
}

export interface MonthSummary {
  month: string;
  income: number;
  expense: number;
  /** Net money moved into savings categories. */
  saved: number;
  leftover: number;
  uncategorized: number;
  /** Money in and out this month that has no category yet. */
  untaggedIn: number;
  untaggedOut: number;
  cashOnHand: number;
  bankBalance: number | null;
  bankBalanceAsOf: string | null;
  byCategory: Record<string, number>;
}
