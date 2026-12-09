import type { Category, CategoryKind } from "../types";

/** Display order of category groups in pickers, Budgets and the Year sheet. */
export const CATEGORY_GROUPS = [
  "Home",
  "Daily life",
  "Family",
  "Lifestyle",
  "Fees & taxes",
  "Savings",
  "Income",
  "Not counted",
] as const;

export function defaultGroup(kind: CategoryKind): string {
  if (kind === "income") return "Income";
  if (kind === "savings") return "Savings";
  if (kind === "transfer") return "Not counted";
  return "Daily life";
}

/** Groups first in CATEGORY_GROUPS order, then any custom group name, then by sort. */
export function compareCategories(a: Category, b: Category): number {
  const ga = groupRank(a.group);
  const gb = groupRank(b.group);
  if (ga !== gb) return ga - gb;
  if (a.group !== b.group) return a.group.localeCompare(b.group);
  return a.sort - b.sort || a.name.localeCompare(b.name);
}

function groupRank(group: string): number {
  const index = (CATEGORY_GROUPS as readonly string[]).indexOf(group);
  // Custom groups sit between the spending groups and Savings.
  return index < 0 ? CATEGORY_GROUPS.indexOf("Savings") - 0.5 : index;
}

/** Taxonomy for brand-new DBs. Budgets start at 0 — live DB budgets are never overwritten. */
export const SEED_CATEGORIES: Category[] = [
  { id: "rent", name: "Rent Payment", kind: "expense", group: "Home", budget: 0, color: "#6b4f3a", sort: 10, excludeFromBudget: false, showInReport: true },
  { id: "electricity", name: "Electricity Bill", kind: "expense", group: "Home", budget: 0, color: "#d4a017", sort: 20, excludeFromBudget: false, showInReport: true },
  { id: "heating", name: "Heating Bill", kind: "expense", group: "Home", budget: 0, color: "#c05621", sort: 30, excludeFromBudget: false, showInReport: true },
  { id: "mobile", name: "Mobile Bill", kind: "expense", group: "Home", budget: 0, color: "#2b6cb0", sort: 40, excludeFromBudget: false, showInReport: true },
  { id: "internet", name: "Internet Bill", kind: "expense", group: "Home", budget: 0, color: "#2c7a7b", sort: 50, excludeFromBudget: false, showInReport: true },
  { id: "transport", name: "Transportation", kind: "expense", group: "Daily life", budget: 0, color: "#2f855a", sort: 60, excludeFromBudget: false, showInReport: true },
  { id: "radio", name: "Radio Tax", kind: "expense", group: "Fees & taxes", budget: 0, color: "#805ad5", sort: 70, excludeFromBudget: false, showInReport: true },
  { id: "groceries", name: "Groceries", kind: "expense", group: "Daily life", budget: 0, color: "#38a169", sort: 80, excludeFromBudget: false, showInReport: true },
  { id: "wifey", name: "Allowance", kind: "expense", group: "Family", budget: 0, color: "#d53f8c", sort: 90, excludeFromBudget: false, showInReport: true },
  { id: "family", name: "Family Contributions", kind: "expense", group: "Family", budget: 0, color: "#c05621", sort: 100, excludeFromBudget: false, showInReport: true },
  { id: "recreation", name: "Recreation Activities", kind: "expense", group: "Lifestyle", budget: 0, color: "#3182ce", sort: 110, excludeFromBudget: false, showInReport: true },
  { id: "investment", name: "Investment", kind: "savings", group: "Savings", budget: 0, color: "#2b6cb0", sort: 120, excludeFromBudget: false, showInReport: true },
  { id: "travel", name: "Traveling", kind: "expense", group: "Lifestyle", budget: 0, color: "#dd6b20", sort: 130, excludeFromBudget: false, showInReport: true },
  { id: "bank_fee", name: "Bank Fee", kind: "expense", group: "Fees & taxes", budget: 0, color: "#718096", sort: 140, excludeFromBudget: false, showInReport: true },
  { id: "shopping", name: "Shopping", kind: "expense", group: "Daily life", budget: 0, color: "#b7791f", sort: 150, excludeFromBudget: false, showInReport: true },
  { id: "insurance", name: "Insurance", kind: "expense", group: "Daily life", budget: 0, color: "#4a5568", sort: 160, excludeFromBudget: false, showInReport: true },
  { id: "leisure", name: "Leisure", kind: "expense", group: "Lifestyle", budget: 0, color: "#e53e3e", sort: 170, excludeFromBudget: false, showInReport: true },
  { id: "education", name: "Education Fee", kind: "expense", group: "Lifestyle", budget: 0, color: "#553c9a", sort: 180, excludeFromBudget: false, showInReport: true },
  { id: "government", name: "Government Fee", kind: "expense", group: "Fees & taxes", budget: 0, color: "#2d3748", sort: 190, excludeFromBudget: false, showInReport: true },
  { id: "bill_settlement", name: "Bill Settlement", kind: "expense", group: "Daily life", budget: 0, color: "#9b2c2c", sort: 200, excludeFromBudget: false, showInReport: true },
  { id: "taxation", name: "Taxation", kind: "expense", group: "Fees & taxes", budget: 0, color: "#744210", sort: 210, excludeFromBudget: false, showInReport: true },
  { id: "miscellaneous", name: "Miscellaneous", kind: "expense", group: "Daily life", budget: 0, color: "#a0aec0", sort: 220, excludeFromBudget: false, showInReport: true },
  { id: "savings", name: "Savings", kind: "savings", group: "Savings", budget: 0, color: "#276749", sort: 230, excludeFromBudget: false, showInReport: true },
  { id: "gifts", name: "Gifts", kind: "expense", group: "Family", budget: 0, color: "#b83280", sort: 240, excludeFromBudget: false, showInReport: true },
  { id: "donation", name: "Donation", kind: "expense", group: "Family", budget: 0, color: "#b7791f", sort: 250, excludeFromBudget: false, showInReport: true },
  { id: "health", name: "Health Insurance", kind: "expense", group: "Daily life", budget: 0, color: "#2b6cb0", sort: 260, excludeFromBudget: false, showInReport: false },

  { id: "salary", name: "Salary Income", kind: "income", group: "Income", budget: 0, color: "#2f5d50", sort: 10, excludeFromBudget: false, showInReport: true },
  { id: "tax_return", name: "Tax Return", kind: "income", group: "Income", budget: 0, color: "#2b6cb0", sort: 20, excludeFromBudget: false, showInReport: true },
  { id: "deposit_refund", name: "Deposit Refund", kind: "income", group: "Income", budget: 0, color: "#2c7a7b", sort: 30, excludeFromBudget: false, showInReport: true },
  { id: "reimbursement", name: "Reimbursed", kind: "income", group: "Income", budget: 0, color: "#38a169", sort: 40, excludeFromBudget: false, showInReport: false },
  { id: "referral", name: "Referral Award", kind: "income", group: "Income", budget: 0, color: "#d69e2e", sort: 45, excludeFromBudget: false, showInReport: false },
  { id: "other_income", name: "Other Income", kind: "income", group: "Income", budget: 0, color: "#718096", sort: 50, excludeFromBudget: false, showInReport: false },

  { id: "to_cash", name: "ATM to cash", kind: "transfer", group: "Not counted", budget: 0, color: "#c4a35a", sort: 5, excludeFromBudget: true, showInReport: false },
  { id: "from_cash", name: "Cash to bank", kind: "transfer", group: "Not counted", budget: 0, color: "#b08968", sort: 6, excludeFromBudget: true, showInReport: false },
  { id: "internal", name: "Internal Transfer", kind: "transfer", group: "Not counted", budget: 0, color: "#a0aec0", sort: 10, excludeFromBudget: true, showInReport: false },
  { id: "loan_out", name: "Money Lent", kind: "transfer", group: "Not counted", budget: 0, color: "#c05621", sort: 20, excludeFromBudget: true, showInReport: false },
  { id: "loan_in", name: "Paid back", kind: "transfer", group: "Not counted", budget: 0, color: "#2f855a", sort: 30, excludeFromBudget: true, showInReport: false },
  { id: "ignore", name: "Ignore", kind: "transfer", group: "Not counted", budget: 0, color: "#cbd5e0", sort: 40, excludeFromBudget: true, showInReport: false },
];
