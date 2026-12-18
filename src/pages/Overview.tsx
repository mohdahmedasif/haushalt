import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Typography } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { formatEur } from "../lib/money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { TrendChart } from "../ui/TrendChart";
import { addMonths, currentMonth, formatDay, formatMonth, monthsBetween } from "../lib/dates";
import { summarizeMonth, visibleInMonth } from "../lib/summary";
import { buildForecast } from "../lib/forecast";
import { buildInsights } from "../lib/insights";
import { withMonth } from "../hooks/useMonth";
import type { DetectedContract } from "../lib/contracts";
import type { CashMovement, Category, GoldLot, Person, Transaction } from "../types";
import { formatGrams, goldTotals } from "../lib/gold";
import { buildLending } from "../lib/lending";
import { findLedgerIssues } from "../lib/health";
import { lastImportedBankDate } from "../lib/importGap";

/** Days between two YYYY-MM-DD dates. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const STALE_IMPORT_DAYS = 14;

export function OverviewPage({
  month,
  transactions,
  categories,
  people = [],
  cashOnHand,
  cashMovements,
  goldLots = [],
  bankBalance,
  bankBalanceAsOf,
  contracts,
}: {
  month: string;
  transactions: Transaction[];
  categories: Category[];
  people?: Person[];
  cashOnHand: number;
  cashMovements: CashMovement[];
  goldLots?: GoldLot[];
  bankBalance: number | null;
  bankBalanceAsOf: string | null;
  contracts: DetectedContract[];
}) {
  const navigate = useNavigate();
  const forecast = buildForecast({
    transactions,
    contracts,
    categories,
    bankBalance,
    cashOnHand,
  });
  const summary = summarizeMonth(month, transactions, categories);
  const monthTx = transactions.filter((tx) => visibleInMonth(tx, month) && !tx.excluded);
  const uncat = monthTx.filter((tx) => !tx.categoryId && tx.splits.length === 0).length;
  const hasAtm = cashMovements.some((m) => m.type === "atm_in" && m.month === month);
  const hasCashSpend = cashMovements.some((m) => m.type === "cash_out" && m.month === month);
  const needCashSpend = hasAtm && !hasCashSpend;
  const gold = goldTotals(goldLots);
  const owed = useMemo(
    () => buildLending(people, transactions).filter((row) => row.outstanding > 0.005),
    [people, transactions],
  );
  const owedTotal = owed.reduce((sum, row) => sum + row.outstanding, 0);
  const today = currentMonth();
  const trend = monthsBetween(addMonths(month, -5), month).map((m) => ({
    label: formatMonth(m).replace(/ \d{4}$/, "").slice(0, 3),
    value: summarizeMonth(m, transactions, categories).leftover,
  }));
  const expenseCats = categories.filter((c) => c.kind === "expense");
  const expenseCap = expenseCats.reduce((sum, c) => sum + c.budget, 0);
  const spentRatio = expenseCap > 0 ? summary.expense / expenseCap : 0;
  const spending = expenseCats
    .map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      budget: c.budget,
      spent: Math.abs(Math.min(0, summary.byCategory[c.id] ?? 0)),
    }))
    .filter((row) => row.spent > 0 || row.budget > 0)
    .sort((a, b) => b.spent - a.spent || b.budget - a.budget)
    .slice(0, 7);
  const overCount = expenseCats.filter(
    (c) => c.budget > 0 && Math.abs(Math.min(0, summary.byCategory[c.id] ?? 0)) > c.budget,
  ).length;
  const issueCount = useMemo(() => findLedgerIssues(transactions, people).length, [transactions, people]);
  const lastImport = lastImportedBankDate(transactions);
  const todayDate = new Date().toISOString().slice(0, 10);
  const importAge = lastImport ? daysBetween(lastImport, todayDate) : null;
  const todos: { key: string; text: string; action: string; to: string }[] = [];
  if (importAge == null || importAge > STALE_IMPORT_DAYS) {
    todos.push({
      key: "import",
      text: importAge == null ? "No bank bookings imported yet" : `Last bank booking is ${importAge} days old`,
      action: "Import CSV",
      to: withMonth("/import", month),
    });
  }
  if (uncat > 0) {
    todos.push({
      key: "uncat",
      text: `${uncat} booking${uncat === 1 ? "" : "s"} in ${formatMonth(month)} need${uncat === 1 ? "s" : ""} a category`,
      action: "Tag them",
      to: withMonth("/transactions", month, { uncat: "1" }),
    });
  }
  if (needCashSpend) {
    todos.push({
      key: "cash",
      text: "You took cash out this month but haven't said what it was spent on",
      action: "Add cash spend",
      to: withMonth("/cash", month),
    });
  }
  if (issueCount > 0) {
    todos.push({
      key: "issues",
      text: `${issueCount} lending or refund booking${issueCount === 1 ? "" : "s"} need${issueCount === 1 ? "s" : ""} attention`,
      action: "Review",
      to: withMonth("/people", month),
    });
  }
  const insights = useMemo(
    () => buildInsights(Number(month.slice(0, 4)), transactions, categories),
    [month, transactions, categories],
  );

  return (
    <>
      <PageHeader
        title="Home"
        extra={
          <Button type="primary" onClick={() => navigate(withMonth("/import", month))}>
            Import CSV
          </Button>
        }
      >
        {formatMonth(month)} · {monthTx.length} booking{monthTx.length === 1 ? "" : "s"}
        {lastImport ? ` · bank imported up to ${formatDay(lastImport)}` : ""}
      </PageHeader>

      <div className="home-hero">
        <div className="hero-panel">
          <BankCard value={bankBalance} asOf={bankBalanceAsOf} />
        </div>
        <div className="hero-panel">
          <div className="stat-label">Until payday</div>
          <div className="stat-value hero">
            <Money value={forecast.availableUntilSalary ?? 0} />
          </div>
          <div className="stat-caption">
            {forecast.nextSalaryDate
              ? `${forecast.daysUntilSalary} day${forecast.daysUntilSalary === 1 ? "" : "s"} left · next salary ${formatDay(forecast.nextSalaryDate)}`
              : "No salary pattern detected yet"}
          </div>
        </div>
        <button
          type="button"
          className="hero-panel clickable home-month"
          onClick={() => navigate(withMonth("/budgets", month))}
        >
          <div className="stat-label">{today === month ? "This month so far" : formatMonth(month)}</div>
          <div className="stat-value hero">
            <Money value={summary.leftover} />
          </div>
          {expenseCap > 0 && (
            <div className={`home-budget-bar${spentRatio > 1 ? " over" : ""}`}>
              <span style={{ width: `${Math.min(100, Math.round(spentRatio * 100))}%` }} />
            </div>
          )}
          <div className="stat-caption">
            {expenseCap > 0
              ? `Spent ${formatEur(summary.expense)} of ${formatEur(expenseCap)} budget`
              : `Spent ${formatEur(summary.expense)}`}
            {` · in ${formatEur(summary.income)}`}
            {summary.saved ? ` · saved ${formatEur(summary.saved)}` : ""}
          </div>
        </button>
      </div>

      <SectionCard title={todos.length ? "To do" : "All caught up"}>
        {todos.length ? (
          <div className="home-todos">
            {todos.map((todo) => (
              <div className="home-todo" key={todo.key}>
                <span>{todo.text}</span>
                <Button size="small" onClick={() => navigate(todo.to)}>
                  {todo.action}
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <Typography.Text type="secondary">
            Bookings are tagged, cash is accounted for and every loan and refund is linked.
          </Typography.Text>
        )}
      </SectionCard>

      <div className="stats-grid cols-3">
        <StatCard
          label="Cash on hand"
          value={<Money value={cashOnHand} />}
          caption="Withdrawals in, cash spending out"
          onClick={() => navigate(withMonth("/cash", month))}
        />
        <StatCard
          label="Owed to you"
          value={<Money value={owedTotal} />}
          caption={owed.length ? `${owed.length} ${owed.length === 1 ? "person" : "people"} · see who` : "Nobody owes you money"}
          onClick={() => navigate(withMonth("/people", month))}
        />
        <StatCard
          label="Gold"
          value={formatGrams(gold.grams)}
          caption={
            gold.lots
              ? `${gold.lots} purchase${gold.lots === 1 ? "" : "s"} · paid ${formatEur(gold.paid)}`
              : "Track bars, coins, jewelry"
          }
          onClick={() => navigate(withMonth("/gold", month))}
        />
      </div>

      <div className="page-hero split-row">
        <SectionCard
          title="Spending vs budget"
          extra={
            <Button type="link" onClick={() => navigate(withMonth("/budgets", month))}>
              {overCount ? `${overCount} over budget` : "All budgets"}
            </Button>
          }
        >
          {spending.length ? (
            <div className="home-spending">
              {spending.map((row) => {
                const over = row.budget > 0 && row.spent > row.budget;
                const ratio = row.budget > 0 ? row.spent / row.budget : row.spent > 0 ? 1 : 0;
                return (
                  <div className={`home-spend-row${over ? " over" : ""}`} key={row.id}>
                    <span className="home-spend-name">
                      <i className="cat-dot" style={{ background: row.color }} />
                      {row.name}
                    </span>
                    <div className="budget-bar">
                      <span style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
                    </div>
                    <span className="home-spend-amount money">
                      {formatEur(row.spent)}
                      {row.budget > 0 && <span className="muted"> / {formatEur(row.budget)}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="No expenses yet" body="Import a bank CSV, or wait for bookings this month." />
          )}
        </SectionCard>
        <SectionCard title="Leftover · last 6 months">
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            Income minus expenses and savings{today === month ? " · this month is still open" : ""}.
          </Typography.Paragraph>
          <TrendChart data={trend} />
        </SectionCard>
      </div>

      <div className="page-hero split-row">
        <SectionCard
          title="Coming before payday"
          extra={
            <Button type="link" onClick={() => navigate(withMonth("/contracts", month))}>
              All contracts
            </Button>
          }
        >
          {forecast.upcoming.length === 0 ? (
            <EmptyState
              title="Nothing due before payday"
              body="Either contracts already booked this cycle, or none were found yet."
            />
          ) : (
            <>
              {forecast.upcoming.map((item) => (
                <div className="upcoming-row" key={item.name + item.date}>
                  <div>
                    <div>{item.name}</div>
                    <Typography.Text type="secondary">{formatDay(item.date)}</Typography.Text>
                  </div>
                  <Money value={item.amount} />
                </div>
              ))}
              <Typography.Text type="secondary">
                Still to go out <Money value={-forecast.remainingOutflows} />
              </Typography.Text>
            </>
          )}
        </SectionCard>
        <SectionCard title="Worth a look">
          {insights.notes.length === 0 ? (
            <EmptyState title="Nothing flagged" body="No tax or investment notes for this year." />
          ) : (
            <div className="insight-list">
              {insights.notes.slice(0, 6).map((note) => (
                <div className="insight-item" key={note.id}>
                  <span className={`insight-chip ${note.severity}`}>{note.severity}</span>
                  <div>
                    <div className="insight-title">{note.title}</div>
                    <div className="insight-body">{note.body}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </>
  );
}

function BankCard({
  value,
  asOf,
}: {
  value: number | null;
  asOf: string | null;
}) {
  return (
    <>
      <div className="stat-label">Girokonto</div>
      <div className="stat-value hero">
        <Money value={value ?? 0} />
      </div>
      <div className="stat-caption">
        {asOf ? `As of ${formatDay(asOf.slice(0, 10))}` : "No bank bookings yet"}
        {" · opening balance + imports"}
      </div>
    </>
  );
}
