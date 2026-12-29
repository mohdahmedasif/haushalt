import { useState } from "react";
import { Select } from "antd";
import { SEED_CATEGORIES, compareCategories } from "../data/categories";
import { addMonths, currentMonth } from "../lib/dates";
import type { Category, CategoryKind } from "../types";

/** "Paid back" is set by linking a reimbursement, not picked by hand. */
const LINK_ONLY = new Set(["loan_in"]);
const SEED_IDS = new Set(SEED_CATEGORIES.map((c) => c.id));
/** Tax comes about once a year, so these never count as unused. */
const ALWAYS_SHOWN = new Set(["income_tax", "tax_refund"]);
const UNUSED_AFTER_MONTHS = 6;

export function categoriesForAmount(categories: Category[], amount?: number): Category[] {
  const pickable = categories.filter((c) => !LINK_ONLY.has(c.id));
  if (amount == null || amount === 0) return pickable;
  // Money in can also be a refund of spending (Shopping, Travel…), which lowers that category.
  const allowed = new Set<CategoryKind>(
    amount > 0 ? ["income", "expense", "savings", "transfer"] : ["expense", "savings", "transfer"],
  );
  return pickable.filter((c) => allowed.has(c.kind));
}

/**
 * Hidden from pickers until "Show all": a built-in category never used, or any
 * category with no booking in the last six months. Transfers and tax always show.
 */
export function isDormant(category: Category, today = currentMonth()): boolean {
  if (ALWAYS_SHOWN.has(category.id) || category.kind === "transfer" || category.lastUsed === undefined) return false;
  if (category.lastUsed === null) return SEED_IDS.has(category.id);
  return category.lastUsed.slice(0, 7) < addMonths(today, -UNUSED_AFTER_MONTHS);
}

/** One flat list: spending, savings, income, then transfers. For money in, income comes first. */
export function categoryOptions(categories: Category[], incomeFirst = false) {
  const sorted = [...categories].sort(compareCategories);
  const ordered = incomeFirst
    ? [...sorted.filter((c) => c.kind === "income"), ...sorted.filter((c) => c.kind !== "income")]
    : sorted;
  return ordered.map((c) => ({ value: c.id, label: c.name }));
}

export function CategorySelect({
  value,
  categories,
  amount,
  onChange,
  size = "middle",
  allowClear = false,
  disabled = false,
  placeholder = "Pick a category",
}: {
  value: string;
  categories: Category[];
  amount?: number;
  onChange: (id: string | null) => void;
  size?: "small" | "middle";
  allowClear?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const current = categories.find((c) => c.id === value);
  const fitting = categoriesForAmount(categories, amount);
  const visible = showAll ? fitting : fitting.filter((c) => !isDormant(c) || c.id === value);
  const hiddenCount = fitting.length - visible.length;
  const optionsFor = current && !visible.some((c) => c.id === current.id) ? [...visible, current] : visible;
  const options = categoryOptions(optionsFor, (amount ?? 0) > 0);
  const SHOW_ALL = "__show_all__";

  return (
    <Select
      size={size}
      showSearch
      allowClear={allowClear}
      disabled={disabled}
      optionFilterProp="label"
      placeholder={placeholder}
      value={value || undefined}
      onChange={(next) => {
        if (next === SHOW_ALL) {
          setShowAll(true);
          return;
        }
        onChange(next || null);
      }}
      style={{ width: "100%" }}
      options={[
        { value: "", label: placeholder },
        ...options,
        ...(hiddenCount > 0
          ? [{ value: SHOW_ALL, label: `Show ${hiddenCount} unused categor${hiddenCount === 1 ? "y" : "ies"}…` }]
          : []),
      ]}
      optionRender={(opt) => {
        if (opt.value === SHOW_ALL) return <span className="cat-opt muted">{String(opt.label)}</span>;
        const cat = categories.find((c) => c.id === opt.value);
        return (
          <span className="cat-opt">
            <i className="cat-dot" style={{ background: cat?.color || "#c4beb4" }} />
            {String(opt.label)}
          </span>
        );
      }}
      labelRender={(props) => {
        const cat = categories.find((c) => c.id === props.value);
        if (!cat) return <span className="cat-opt muted">{placeholder}</span>;
        return (
          <span className="cat-opt">
            <i className="cat-dot" style={{ background: cat.color }} />
            {cat.name}
          </span>
        );
      }}
    />
  );
}
