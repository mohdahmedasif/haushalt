# Plan: tidy categories, lending and imports

Status: proposal, nothing implemented yet.

Goal: make the books easier to organise. Fewer, grouped categories. One place to see who owes what. Loans and repayments that work across months and across split bookings.

The figures below are counts from one real profile, used only to show the size of each problem.

---

## Part A: Categories

### Problems

- 38 categories in one flat list. 10 have never been used, but most still have rules, so they keep appearing in pickers.
- Overlapping pairs: Recreation / Leisure, Insurance / Health Insurance, Government Fee / Taxation / Radio Tax, Bill Settlement / Miscellaneous, Electricity / Heating, Mobile / Internet, Gifts / Donation.
- Investment is an `expense`, so moving money into savings or gold looks like overspending.
- An unlinked `reimbursement` counts as income. Refunds linked to their purchase are already netted (`summary.ts` skips them and lowers the purchase), but unlinked ones raise income.
- Shopping is a catch-all: 23 rules.

### A1. Category groups

- Add `group: string` to `Category` (`types.ts`) and a `group` column on `categories`, with a migration in `server/db.ts`.
- Groups: **Home, Daily life, Family, Lifestyle, Fees & taxes, Savings, Income, Not counted.**
- Grouped headings and subtotals in the category picker (`CategorySelect.tsx`), on Budgets and on the Year sheet (`report.ts`).
- Users can move a category to another group in Settings.

### A2. A `savings` category type

- Add `"savings"` to `CategoryKind`. Move `investment` and `savings` to it.
- `summary.ts` gets a third total: **Income − Spending − Saved = Leftover**. Savings no longer count in `expense`.
- `insights.ts` already reads `investment` and `savings` by ID, so it keeps working. Check its year-to-date figures.

### A3. Merge overlapping categories

The **surviving category keeps its existing ID** and is renamed, so rules, code and backups that point at it keep working.

| Survivor (ID → new name) | Absorbs | Group |
| --- | --- | --- |
| `electricity` → Utilities | `heating` | Home |
| `mobile` → Phone & Internet | `internet` | Home |
| `insurance` → Insurance & Health | `health` | Daily life |
| `recreation` → Leisure & Sport | `leisure` | Lifestyle |
| `taxation` → Taxes & Government | `government`, `radio` | Fees & taxes |
| `donation` → Gifts & Donations | `gifts` | Family |
| `miscellaneous` → Other | `bill_settlement` | Daily life |
| `tax_return` → Refunds & Returns | `deposit_refund` | Income |
| `other_income` → Other Income | `referral` | Income |

These stay as they are, only grouped:

- **Home:** `rent`
- **Daily life:** `groceries`, `shopping`, `transport`
- **Family:** `wifey`, `family`
- **Lifestyle:** `travel`, `education`
- **Fees & taxes:** `bank_fee`
- **Income:** `salary`
- **Savings:** `investment`, `savings`
- **Not counted:** `to_cash`, `from_cash`, `internal`, `loan_out`, `loan_in`, `reimbursement`, `ignore`

`to_cash` and `from_cash` are **not** merged. The wallet sync code depends on them (26 references). They only share the "Not counted" group.

That's 38 categories down to 27, in 8 groups.

#### How the merge must work

`ensureSeedCategories()` runs on every startup and re-adds any category from `SEED_CATEGORIES` that is missing. A merge done straight in the database would come back after a restart. So:

1. Remove the absorbed IDs from `SEED_CATEGORIES` (`src/data/categories.ts`). Update their names, groups and kinds there.
2. Add `migrateMergedCategories()` to `ensureSeedCategories()`, following the existing `migrateZakatToDonation()`. For each `from → to`:
   - `reassignCategory(from, to)`, which already moves bookings, split parts, cash entries and rules
   - add the `from` budget to the `to` budget
   - delete the `from` category
   - skip quietly if `from` no longer exists, so it is safe to run repeatedly
3. Rename survivors only if they still have the old built-in name (`UPDATE … WHERE name = old`), the same way the existing renames work. Names the user chose are kept.
4. Point the `SEED_RULES` in `src/data/rules.ts` at the survivors (e.g. `r-radio*` → `taxation`).
5. Write a backup file automatically before the first run of the migration.

#### Hard-coded IDs to update

| Where | What | Change |
| --- | --- | --- |
| `categorize.ts:16-17` | `insurance` spread over 12 months, `radio` over 3 | Move the spread to rule level (`r-radio*` spreads 3 months), so `taxation` and monthly health bills aren't spread by mistake |
| `categorize.ts:169-188` | Special handling for `taxation`, `heating` | Check against the merged IDs |
| `categorize.ts:305-308` | Income list with `deposit_refund`, `referral` | Swap in the survivors |
| `forecast.ts:199` | `leisure` ID | Check whether it is a category reference, and point it at `recreation` if so |
| `insights.ts:180` | `tax_return` | Fine; the ID is kept |

### A4. Reimbursements that aren't linked yet

- Linked refunds stay as they are: netted against the purchase.
- An unlinked `reimbursement` should not quietly count as income. Show it in a "Needs attention" list (see B5) with a one-click link to a matching purchase.
- **Decision needed:** until it is linked, count it as income (as now), lower spending, or leave it out?

### A5. Hide unused categories

- Categories with no bookings in the last 6 months are hidden from pickers but stay in reports. There is a "Show all" toggle.

---

## Part B: Lending, splits and repayments

### Problems

- There's no page for "who owes me what". `buildLending()` in `lending.ts` already works out lent, repaid and open per person, but **no page uses it**. Loans only show as a filter on Transactions and inside each booking's drawer.
- A repayment links to **one** loan only (`loanOriginId`). One transfer paying back two months can't be recorded. Real data has 1 over-repaid loan and 6 unlinked reimbursements.
- A booking holds **one** borrower (`loanPersonId`). A split can't lend parts to two people. Real data has a split with a lent part and no person on it.
- "Money lent to a person" and "money expected back from a shop or employer" share the same fields and drawer, with slightly different rules (`originKind`), which makes them hard to tell apart.
- Leftover data: ignored bookings still carry a `reimburseAmount`.
- Cash wallet entries can't be loans or repayments.

### B1. People page (do first; no data changes)

- New page `/people` in `nav.ts` and `Sidebar.tsx`.
- One row per person: lent, repaid, still open, last activity, sorted by open amount. Uses `buildLending()`.
- Clicking a row opens that person's timeline across all months (loans and repayments), with links to each booking.
- Separate section, **Expected refunds**: open `reimburseAmount` from shops or employers (`originKind === "back"`).
- Overview card: "Owed to you: total · N people".

### B2. One repayment covering several loans

- New table `loan_links(id, payback_id, origin_id, amount)`.
- Migration: each existing `loanOriginId` becomes one row with the full repayment amount. Keep the column for one release, then remove it.
- `repaidPortion()`, `paybacksByOrigin()`, `loanOriginStatus()` and `summary.ts` read from `loan_links`.
- Linking: when you pick a repayment, the app proposes spreading it over that person's open loans, oldest first. You can change the amounts. The total can't be more than the repayment.
- Over-repaid loans: the extra is reported, not hidden.

### B3. A borrower on each split part

- Add `personId?: string` to `SplitLine`.
- Migration: when a booking has `loanPersonId` and `loan_out` split parts, copy the person onto each of those parts.
- `loanShare()` and `buildLending()` count each part against its own person.
- Split editor (`Transactions.tsx`): a `loan_out` part needs a person.

### B4. Separate "lent" from "expected back"

- Same code underneath, separate wording and screens: **Lent / Paid back** for people, **Expected / Refunded** for shops and employers.
- The Transactions filter gets two choices instead of one "Lent" filter.

### B5. Data health check

A "Needs attention" list on the People page, which also runs after each import:

- unlinked repayments and reimbursements
- over-repaid loans
- lent split parts with no person
- excluded or ignored bookings that still carry `reimburseAmount` (one-click fix: clear it)

### B6. Cash loans (optional, last)

- Let a cash movement (`Cash.tsx`, `wallet.ts`) be marked "lent to" or "paid back by" a person, so the People page covers cash too.

---

## Part C: Imports

### C1. Warn about gaps between imports

- Found while reconciling: bookings dated between the end of one export and the start of the next were never imported, and nothing flagged it.
- In the import preview: if the file's earliest booking date is later than the latest imported booking date, show a warning: "This file starts on X, but your last import ended on Y. Bookings between them may be missing. Export a longer date range."
- Optional: compare against the bank's closing balance when the CSV has one.

---

## Order of work

| Phase | Items | Changes data? |
| --- | --- | --- |
| 1 | C1 import gap warning, B1 People page, B5 health check (report only) | No |
| 2 | A1 groups, A2 savings type, A5 hide unused | Schema only (new columns) |
| 3 | A3 merges, A4 reimbursement handling | Yes: migration plus automatic backup |
| 4 | B2 several loans per repayment, B3 person per split part, B4 wording | Yes: migration plus automatic backup |
| 5 | B6 cash loans | Yes |

Each phase is its own PR.

## Testing

- Migration tests with a **made-up** fixture database: merges are applied, budgets added up, split parts and rules moved, running twice changes nothing, a renamed category keeps the user's name.
- `summary.ts` tests: totals the same before and after the merges, except savings (now separate) and unlinked reimbursements (per the A4 decision).
- `lending.ts` tests: one repayment over two loans, partial repayment, over-repayment, a split lent to two people.
- Import test: the gap warning appears only when the dates don't overlap.
- Fixtures use invented names, IBANs and round amounts, never real exports.

## Decisions needed

1. A4: until it is linked, count an unlinked reimbursement as income, lower spending, or leave it out?
2. A3: are the merge pairs right? Anything to keep separate (e.g. Mobile vs Internet)?
3. Keep `savings` and `investment` as two categories, or merge them into one?
4. B6: is cash lending needed now, or later?
