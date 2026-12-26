import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Alert, Spin, Typography } from "antd";
import { api } from "./api";
import { AppShell } from "./components/AppShell";
import { useMonth, withMonth } from "./hooks/useMonth";
import type {
  CashMovement,
  Category,
  CategoryRule,
  GoldLot,
  GoldPrice,
  ImportBatch,
  Person,
  Transaction,
} from "./types";
import { OverviewPage } from "./pages/Overview";
import { TransactionsPage } from "./pages/Transactions";
import { ImportPage } from "./pages/Import";
import { BudgetsPage } from "./pages/Budgets";
import { RulesPage } from "./pages/Rules";
import { CashPage } from "./pages/Cash";
import { GoldPage } from "./pages/Gold";
import { ContractsPage } from "./pages/Contracts";
import { ReportPage } from "./pages/Report";
import { SetupWizard } from "./pages/SetupWizard";
import { SettingsPage } from "./pages/Settings";
import { PeoplePage } from "./pages/People";
import { RefundsPage } from "./pages/Refunds";
import { findLedgerIssues } from "./lib/health";
import type { DetectedContract } from "./lib/contracts";
import { buildWorth } from "./lib/worth";

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [imports, setImports] = useState<ImportBatch[]>([]);
  const [cashBalance, setCashBalance] = useState(0);
  const [bankBalance, setBankBalance] = useState<number | null>(null);
  const [bankBalanceAsOf, setBankBalanceAsOf] = useState<string | null>(null);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [onboarded, setOnboarded] = useState(true);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [goldLots, setGoldLots] = useState<GoldLot[]>([]);
  const [goldPrice, setGoldPrice] = useState<GoldPrice | null>(null);
  const [contractRows, setContractRows] = useState<DetectedContract[]>([]);
  const [contractProvider, setContractProvider] = useState("local-pattern-model");
  const [contractsBusy, setContractsBusy] = useState(false);
  const { month, setMonth, range } = useMonth();
  const navigate = useNavigate();

  const reload = useCallback(async () => {
    const [tx, cats, ppl, rls, imps, cash, account, contracts, gold] = await Promise.all([
      api.transactions(),
      api.categories(),
      api.people(),
      api.rules(),
      api.imports(),
      api.cash(),
      api.account(),
      api.contracts(),
      api.gold(),
    ]);
    setTransactions(tx);
    setCategories(cats);
    setPeople(ppl);
    setRules(rls);
    setImports(imps);
    setCashBalance(cash.balance);
    setBankBalance(account.bankBalance);
    setBankBalanceAsOf(account.bankBalanceAsOf);
    setOpeningBalance(account.openingBalance);
    setOnboarded(account.onboarded);
    setCashMovements(cash.movements);
    setGoldLots(gold.lots);
    setContractRows(contracts.contracts);
    setContractProvider(contracts.provider);
    setReady(true);
    // Comes from the internet, so never hold up the app for it.
    if (gold.lots.length) {
      api.goldPrice().then(
        ({ price }) => setGoldPrice(price),
        () => {},
      );
    }
  }, []);

  const worth = useMemo(
    () => buildWorth({ bankBalance, cashOnHand: cashBalance, transactions, categories, people, goldLots, goldPrice }),
    [bankBalance, cashBalance, transactions, categories, people, goldLots, goldPrice],
  );

  useEffect(() => {
    reload().catch((err) => {
      setError(err instanceof Error ? err.message : "API is not running");
      setReady(true);
    });
  }, [reload]);

  if (!ready) {
    return (
      <div className="splash">
        <Spin size="large" tip="Opening Haushalt…">
          <div style={{ minHeight: 48 }} />
        </Spin>
      </div>
    );
  }

  if (!error && !onboarded) {
    return <SetupWizard onDone={reload} />;
  }

  if (error && transactions.length === 0) {
    return (
      <div className="offline">
        <div className="offline-card">
          <Typography.Title level={3} style={{ fontFamily: "var(--font-serif)" }}>
            Haushalt is offline
          </Typography.Title>
          <Typography.Paragraph>
            Start the app with <Typography.Text code>npm run dev</Typography.Text>, or with Docker Compose.
          </Typography.Paragraph>
          <Alert type="error" message={error} />
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="/"
          element={
            <OverviewPage
              month={month}
              transactions={transactions}
              categories={categories}
              people={people}
              cashOnHand={cashBalance}
              cashMovements={cashMovements}
              bankBalance={bankBalance}
              bankBalanceAsOf={bankBalanceAsOf}
              contracts={contractRows}
              worth={worth}
            />
          }
        />
        <Route
          path="/cash"
          element={
            <CashPage
              month={month}
              balance={cashBalance}
              movements={cashMovements}
              categories={categories}
              people={people}
              onAdd={async (body) => {
                await api.addCash(body);
                await reload();
              }}
              onPatch={async (id, body) => {
                await api.patchCash(id, body);
                await reload();
              }}
              onDelete={async (id) => {
                await api.deleteCash(id);
                await reload();
              }}
            />
          }
        />
        <Route
          path="/gold"
          element={
            <GoldPage
              lots={goldLots}
              price={goldPrice}
              onAdd={async (body) => {
                await api.addGold(body);
                await reload();
              }}
              onPatch={async (id, body) => {
                await api.patchGold(id, body);
                await reload();
              }}
              onDelete={async (id) => {
                await api.deleteGold(id);
                await reload();
              }}
            />
          }
        />
        <Route
          path="/transactions"
          element={
            <TransactionsPage
              month={month}
              range={range}
              transactions={transactions}
              categories={categories}
              people={people}
              cashMovements={cashMovements}
              openingBalance={openingBalance}
              onMonthChange={setMonth}
              onDeleteOldLoan={async (id) => {
                await api.deleteOldLoan(id);
                await reload();
              }}
              onPatch={async (id, patch) => {
                await api.patchTransaction(id, patch);
                await reload();
              }}
              onPatchCash={async (id, body) => {
                await api.patchCash(id, body);
                await reload();
              }}
              onDeleteCash={async (id) => {
                await api.deleteCash(id);
                await reload();
              }}
            />
          }
        />
        <Route
          path="/people"
          element={
            <PeoplePage
              month={month}
              transactions={transactions}
              people={people}
              onPatch={async (id, patch) => {
                await api.patchTransaction(id, patch);
                await reload();
              }}
              actions={{
                onAdd: async (name) => {
                  const person = await api.addPerson({ name });
                  await reload();
                  return person;
                },
                onAddOldLoan: async (body) => {
                  await api.addOldLoan(body);
                  await reload();
                },
                onUpdate: async (id, patch) => {
                  await api.updatePerson(id, patch);
                  await reload();
                },
                onDelete: async (id, moveTo) => {
                  await api.deletePerson(id, moveTo);
                  await reload();
                },
              }}
            />
          }
        />
        <Route path="/refunds" element={<RefundsPage month={month} transactions={transactions} />} />
        <Route
          path="/import"
          element={
            <ImportPage
              imports={imports}
              ledger={transactions}
              issueCount={findLedgerIssues(transactions, people).length}
              onOpenIssues={() => navigate(withMonth("/people", month))}
              onPreview={api.previewImport}
              onCommit={async (fileName, csvText, includeSoft) => {
                const batch = await api.commitImport(fileName, csvText, includeSoft);
                await reload();
                return batch;
              }}
            />
          }
        />
        <Route
          path="/budgets"
          element={
            <BudgetsPage
              month={month}
              categories={categories}
              transactions={transactions}
              rules={rules}
              onSave={async (id, patch) => {
                await api.patchCategory(id, patch);
                await reload();
              }}
              onAdd={async (body) => {
                await api.addCategory(body);
                await reload();
              }}
              onDelete={async (id, moveTo) => {
                await api.deleteCategory(id, moveTo);
                await reload();
              }}
            />
          }
        />
        <Route
          path="/contracts"
          element={
            <ContractsPage
              contracts={contractRows}
              provider={contractProvider}
              busy={contractsBusy}
              onRefresh={async () => {
                setContractsBusy(true);
                try {
                  const result = await api.analyzeContracts();
                  setContractRows(result.contracts);
                  setContractProvider(result.provider);
                } finally {
                  setContractsBusy(false);
                }
              }}
            />
          }
        />
        <Route
          path="/year"
          element={
            <ReportPage
              year={Number(month.slice(0, 4))}
              onYearChange={(year) => setMonth(`${year}-${month.slice(5)}`)}
              transactions={transactions}
              categories={categories}
            />
          }
        />
        <Route
          path="/rules"
          element={
            <RulesPage
              rules={rules}
              categories={categories}
              uncategorizedCount={transactions.filter((tx) => !tx.excluded && !tx.categoryId && tx.splits.length === 0).length}
              onAdd={async (rule) => {
                await api.addRule(rule);
                await reload();
              }}
              onDelete={async (id) => {
                await api.deleteRule(id);
                await reload();
              }}
              onApply={async () => {
                const result = await api.applyRules();
                await reload();
                return result;
              }}
            />
          }
        />
        <Route path="/settings" element={<SettingsPage onChanged={reload} />} />
        <Route path="*" element={<Navigate to={withMonth("/", month)} replace />} />
      </Route>
    </Routes>
  );
}
