import type { Category, CategoryKind } from "../types";

/** Spending first, then savings, income and transfers; in their usual order within each. */
const KIND_ORDER: CategoryKind[] = ["expense", "savings", "income", "transfer"];

export function compareCategories(a: Category, b: Category): number {
  return KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.sort - b.sort || a.name.localeCompare(b.name);
}

/** Categories folded into another one: bookings, split parts, cash, rules and budget move across. */
export const MERGED_CATEGORIES: { from: string; to: string }[] = [
  { from: "heating", to: "electricity" },
  { from: "internet", to: "mobile" },
  { from: "health", to: "insurance" },
  { from: "leisure", to: "recreation" },
  { from: "government", to: "taxation" },
  { from: "radio", to: "taxation" },
  { from: "gifts", to: "donation" },
  { from: "bill_settlement", to: "miscellaneous" },
  { from: "deposit_refund", to: "tax_return" },
  { from: "referral", to: "other_income" },
];

/** Built-in names that changed. Applied only while a category still has its old built-in name. */
export const RENAMED_CATEGORIES: { id: string; from: string; to: string }[] = [
  { id: "electricity", from: "Electricity Bill", to: "Utilities" },
  { id: "mobile", from: "Mobile Bill", to: "Phone & Internet" },
  { id: "insurance", from: "Insurance", to: "Insurance & Health" },
  { id: "recreation", from: "Recreation Activities", to: "Leisure & Sport" },
  { id: "taxation", from: "Taxation", to: "Taxes & Government" },
  { id: "donation", from: "Donation", to: "Gifts & Donations" },
  { id: "miscellaneous", from: "Miscellaneous", to: "Other" },
  { id: "tax_return", from: "Tax Return", to: "Refunds & Returns" },
  { id: "to_cash", from: "ATM to cash", to: "Cash Withdrawal" },
  { id: "from_cash", from: "Cash to bank", to: "Cash Deposit" },
  { id: "loan_out", from: "Money Lent", to: "Lent Out" },
];

/** Taxonomy for brand-new DBs. Budgets start at 0 — live DB budgets are never overwritten. */
export const SEED_CATEGORIES: Category[] = [
  { id: "rent", name: "Rent Payment", kind: "expense", budget: 0, color: "#6b4f3a", sort: 10, excludeFromBudget: false, showInReport: true },
  { id: "electricity", name: "Utilities", kind: "expense", budget: 0, color: "#d4a017", sort: 20, excludeFromBudget: false, showInReport: true },
  { id: "mobile", name: "Phone & Internet", kind: "expense", budget: 0, color: "#2b6cb0", sort: 40, excludeFromBudget: false, showInReport: true },
  { id: "transport", name: "Transportation", kind: "expense", budget: 0, color: "#2f855a", sort: 60, excludeFromBudget: false, showInReport: true },
  { id: "groceries", name: "Groceries", kind: "expense", budget: 0, color: "#38a169", sort: 80, excludeFromBudget: false, showInReport: true },
  { id: "wifey", name: "Allowance", kind: "expense", budget: 0, color: "#d53f8c", sort: 90, excludeFromBudget: false, showInReport: true },
  { id: "family", name: "Family Contributions", kind: "expense", budget: 0, color: "#c05621", sort: 100, excludeFromBudget: false, showInReport: true },
  { id: "recreation", name: "Leisure & Sport", kind: "expense", budget: 0, color: "#3182ce", sort: 110, excludeFromBudget: false, showInReport: true },
  { id: "investment", name: "Investment", kind: "savings", budget: 0, color: "#2b6cb0", sort: 120, excludeFromBudget: false, showInReport: true },
  { id: "travel", name: "Traveling", kind: "expense", budget: 0, color: "#dd6b20", sort: 130, excludeFromBudget: false, showInReport: true },
  { id: "bank_fee", name: "Bank Fee", kind: "expense", budget: 0, color: "#718096", sort: 140, excludeFromBudget: false, showInReport: true },
  { id: "shopping", name: "Shopping", kind: "expense", budget: 0, color: "#b7791f", sort: 150, excludeFromBudget: false, showInReport: true },
  { id: "insurance", name: "Insurance & Health", kind: "expense", budget: 0, color: "#4a5568", sort: 160, excludeFromBudget: false, showInReport: true },
  { id: "education", name: "Education Fee", kind: "expense", budget: 0, color: "#553c9a", sort: 180, excludeFromBudget: false, showInReport: true },
  { id: "income_tax", name: "Income tax", kind: "expense", budget: 0, color: "#9b2c2c", sort: 205, excludeFromBudget: false, showInReport: true },
  { id: "taxation", name: "Taxes & Government", kind: "expense", budget: 0, color: "#744210", sort: 210, excludeFromBudget: false, showInReport: true },
  { id: "miscellaneous", name: "Other", kind: "expense", budget: 0, color: "#a0aec0", sort: 220, excludeFromBudget: false, showInReport: true },
  { id: "savings", name: "Savings", kind: "savings", budget: 0, color: "#276749", sort: 230, excludeFromBudget: false, showInReport: true },
  { id: "donation", name: "Gifts & Donations", kind: "expense", budget: 0, color: "#b7791f", sort: 250, excludeFromBudget: false, showInReport: true },

  { id: "salary", name: "Salary Income", kind: "income", budget: 0, color: "#2f5d50", sort: 10, excludeFromBudget: false, showInReport: true },
  { id: "tax_refund", name: "Tax return", kind: "income", budget: 0, color: "#2c7a7b", sort: 15, excludeFromBudget: false, showInReport: true },
  { id: "tax_return", name: "Refunds & Returns", kind: "income", budget: 0, color: "#2b6cb0", sort: 20, excludeFromBudget: false, showInReport: true },
  { id: "reimbursement", name: "Reimbursed", kind: "income", budget: 0, color: "#38a169", sort: 40, excludeFromBudget: false, showInReport: false },
  { id: "other_income", name: "Other Income", kind: "income", budget: 0, color: "#718096", sort: 50, excludeFromBudget: false, showInReport: false },

  { id: "to_cash", name: "Cash Withdrawal", kind: "transfer", budget: 0, color: "#c4a35a", sort: 5, excludeFromBudget: true, showInReport: false },
  { id: "from_cash", name: "Cash Deposit", kind: "transfer", budget: 0, color: "#b08968", sort: 6, excludeFromBudget: true, showInReport: false },
  { id: "internal", name: "Internal Transfer", kind: "transfer", budget: 0, color: "#a0aec0", sort: 10, excludeFromBudget: true, showInReport: false },
  { id: "loan_out", name: "Lent Out", kind: "transfer", budget: 0, color: "#c05621", sort: 20, excludeFromBudget: true, showInReport: false },
  { id: "loan_in", name: "Paid back", kind: "transfer", budget: 0, color: "#2f855a", sort: 30, excludeFromBudget: true, showInReport: false },
  { id: "ignore", name: "Ignore", kind: "transfer", budget: 0, color: "#cbd5e0", sort: 40, excludeFromBudget: true, showInReport: false },
];

/** Bookings in these categories never count as income or spending. */
export const LEFT_OUT_CATEGORIES = ["ignore", "to_cash", "from_cash", "internal"];

/** Only the category decides. A split booking counts line by line. */
export function isLeftOut(tx: { categoryId: string | null; splits: unknown[] }): boolean {
  return tx.splits.length === 0 && tx.categoryId !== null && LEFT_OUT_CATEGORIES.includes(tx.categoryId);
}
