import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Switch, Table } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { formatDayShort } from "../lib/dates";
import { buildLending, type LendingRow } from "../lib/lending";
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
  const [showSettled, setShowSettled] = useState(false);

  const lending = useMemo(() => buildLending(people, transactions), [people, transactions]);
  const issues = useMemo(() => findLedgerIssues(transactions, people), [transactions, people]);
  const open = lending.filter((row) => row.outstanding > 0.005);
  const shown = showSettled ? lending : open;
  const owed = open.reduce((sum, row) => sum + row.outstanding, 0);

  function openBooking(id: string) {
    navigate(withMonth("/transactions", month, { open: id }));
  }

  return (
    <>
      <PageHeader title="People">Who owes you money · across every month</PageHeader>

      <div className="stats-grid">
        <StatCard label="Owed to you" value={<Money value={owed} />} caption={`${open.length} ${open.length === 1 ? "person" : "people"}`} />
        <StatCard label="People" value={people.filter((p) => p.role !== "self").length} caption="Add, rename or link below" />
        <StatCard
          label="Needs attention"
          value={issues.length}
          caption={issues.length ? "See the list below" : "Everything adds up"}
        />
      </div>

      {issues.length > 0 && (
        <SectionCard title="Needs attention" padded={false}>
          <p className="mb-of" style={{ padding: "0 16px 8px" }}>
            Each line is a booking the app can't sort out alone. Click Open, answer the question, and the line goes away.
          </p>
          <Table<LedgerIssue>
            size="middle"
            rowKey={(issue) => `${issue.kind}:${issue.txId}`}
            dataSource={issues}
            pagination={issues.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
            columns={[
              { title: "Date", width: 88, render: (_, issue) => formatDayShort(issue.date) },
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

      <SectionCard
        title="Lent to people"
        padded={false}
        extra={
          <label className="tx-hide-excluded">
            <Switch size="small" checked={showSettled} onChange={setShowSettled} />
            Show paid back
          </label>
        }
      >
        <Table<LendingRow>
          size="middle"
          rowKey={(row) => row.person.id}
          dataSource={shown}
          pagination={false}
          locale={{
            emptyText: (
              <EmptyState
                title={lending.length ? "Nobody owes you money" : "No money lent yet"}
                body="Tag money you give a person as Lent Out, then link what they pay back."
              />
            ),
          }}
          expandable={{
            expandRowByClick: true,
            expandedRowRender: (row) => <PersonTimeline row={row} onOpen={openBooking} />,
          }}
          columns={[
            { title: "Person", render: (_, row) => <span className="tx-payee">{row.person.name}</span> },
            { title: "Lent", align: "right", width: 120, render: (_, row) => <Money value={-row.lent} /> },
            { title: "Paid back", align: "right", width: 120, render: (_, row) => <Money value={row.repaid} /> },
            {
              title: "Still open",
              align: "right",
              width: 120,
              render: (_, row) => (row.outstanding > 0.005 ? <Money value={row.outstanding} /> : <span className="tx-muted">Settled</span>),
            },
            {
              title: "Last activity",
              width: 120,
              render: (_, row) => formatDayShort(row.lines[row.lines.length - 1]?.date ?? ""),
            },
          ]}
        />
      </SectionCard>

      <ManagePeople people={people} transactions={transactions} actions={{ ...actions, onPatch }} />

    </>
  );
}

function PersonTimeline({ row, onOpen }: { row: LendingRow; onOpen: (id: string) => void }) {
  let running = 0;
  const lines = row.lines.map((line) => {
    running += line.direction === "lent" ? line.amount : -line.amount;
    return { ...line, running: Math.round(running * 100) / 100 };
  });
  return (
    <ul className="people-timeline">
      {lines.map((line) => (
        <li key={`${line.direction}:${line.id}`}>
          <button type="button" onClick={() => onOpen(line.id)}>
            <span className="mb-date">{formatDayShort(line.date)}</span>
            <span className="people-line-what">{line.direction === "lent" ? "Lent" : "Paid back"}</span>
            <span className="people-line-purpose">{line.purpose}</span>
            <Money value={line.direction === "lent" ? -line.amount : line.amount} />
            <span className="people-line-running">
              open <Money value={line.running} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
