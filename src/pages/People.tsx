import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Table } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { formatDayShort } from "../lib/dates";
import { buildLending } from "../lib/lending";
import { findLedgerIssues, type LedgerIssue } from "../lib/health";
import { withMonth } from "../hooks/useMonth";
import type { Person, Transaction } from "../types";
import { ManagePeople, type PeopleActions } from "./PeopleManage";

const ISSUE_LABEL: Record<LedgerIssue["kind"], string> = {
  unlinked: "What does it pay back?",
  "over-repaid": "Paid back too much",
  "no-person": "Lent to whom?",
  "stale-reimburse": "Leftover data",
};

export function PeoplePage({
  month,
  transactions,
  people,
  onPatch,
  actions,
}: {
  month: string;
  transactions: Transaction[];
  people: Person[];
  onPatch: (id: string, patch: Partial<Transaction>) => Promise<void>;
  actions: Omit<PeopleActions, "onPatch">;
}) {
  const navigate = useNavigate();

  const lending = useMemo(() => buildLending(people, transactions), [people, transactions]);
  const issues = useMemo(() => findLedgerIssues(transactions, people), [transactions, people]);
  const open = lending.filter((row) => row.outstanding > 0.005);
  const owed = open.reduce((sum, row) => sum + row.outstanding, 0);

  function openBooking(id: string) {
    navigate(withMonth("/transactions", month, { open: id }));
  }

  return (
    <>
      <PageHeader title="People">Who owes you money · across every month</PageHeader>

      <div className="stats-grid cols-3">
        <StatCard label="Owed to you" value={<Money value={owed} />} caption={`${open.length} ${open.length === 1 ? "person" : "people"}`} />
        <StatCard label="People" value={people.filter((p) => p.role !== "self").length} />
        <StatCard
          label="Needs attention"
          value={issues.length}
        />
      </div>

      {issues.length > 0 && (
        <SectionCard title="Needs attention" padded={false}>
          <Table<LedgerIssue>
            size="middle"
            rowKey={(issue) => `${issue.kind}:${issue.txId}`}
            dataSource={issues}
            pagination={issues.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
            columns={[
              { title: "Date", width: 116, render: (_, issue) => formatDayShort(issue.date) },
              {
                title: "Booking",
                render: (_, issue) => (
                  <div>
                    <div className="tx-payee">{issue.label}</div>
                    <div className="tx-purpose">{issue.detail}</div>
                  </div>
                ),
              },
              {
                title: "Question",
                width: 190,
                render: (_, issue) => <span className="tx-flag loan-wait">{ISSUE_LABEL[issue.kind]}</span>,
              },
              { title: "Amount", align: "right", width: 120, render: (_, issue) => <Money value={issue.amount} /> },
              {
                title: "",
                width: 150,
                align: "right",
                render: (_, issue) => (
                  <span className="people-actions">
                    {issue.fix && (
                      <Button size="small" onClick={() => void onPatch(issue.txId, issue.fix!)}>
                        Fix
                      </Button>
                    )}
                    <Button size="small" type="link" onClick={() => openBooking(issue.txId)}>
                      Open
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      <ManagePeople
        people={people}
        lending={lending}
        transactions={transactions}
        actions={{ ...actions, onPatch }}
        onOpen={openBooking}
      />
    </>
  );
}
