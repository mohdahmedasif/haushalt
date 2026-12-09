import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Switch, Table } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { formatDayShort } from "../lib/dates";
import { allLoanOrigins, buildLending, loanOriginStatus, originKind, type LendingRow } from "../lib/lending";
import { findLedgerIssues, type LedgerIssue } from "../lib/health";
import { withMonth } from "../hooks/useMonth";
import type { Person, Transaction } from "../types";

const ISSUE_LABEL: Record<LedgerIssue["kind"], string> = {
  unlinked: "Not linked",
  "over-repaid": "Over-repaid",
  "no-person": "No person",
  "stale-reimburse": "Leftover data",
};

export function PeoplePage({
  month,
  transactions,
  people,
  onPatch,
}: {
  month: string;
  transactions: Transaction[];
  people: Person[];
  onPatch: (id: string, patch: Partial<Transaction>) => Promise<void>;
}) {
  const navigate = useNavigate();
  const [showSettled, setShowSettled] = useState(false);
  const [showRefunds, setShowRefunds] = useState(false);

  const lending = useMemo(() => buildLending(people, transactions), [people, transactions]);
  const issues = useMemo(() => findLedgerIssues(transactions, people), [transactions, people]);
  const refunds = useMemo(
    () =>
      allLoanOrigins(transactions)
        .filter((tx) => originKind(tx) === "back")
        .map((tx) => loanOriginStatus(tx, transactions))
        .filter((status) => showRefunds || !status.settled)
        .sort((a, b) =>
          (b.origin.valueDate || b.origin.bookingDate).localeCompare(a.origin.valueDate || a.origin.bookingDate),
        ),
    [transactions, showRefunds],
  );

  const open = lending.filter((row) => row.outstanding > 0.005);
  const shown = showSettled ? lending : open;
  const owed = open.reduce((sum, row) => sum + row.outstanding, 0);
  const expected = refunds.filter((s) => !s.settled).reduce((sum, s) => sum + s.outstanding, 0);

  function openBooking(id: string) {
    navigate(withMonth("/transactions", month, { open: id }));
  }

  return (
    <>
      <PageHeader title="People">Who owes you money, and what is still coming back · across every month</PageHeader>

      <div className="stats-grid">
        <StatCard label="Owed to you" value={<Money value={owed} />} caption={`${open.length} ${open.length === 1 ? "person" : "people"}`} />
        <StatCard label="Expected refunds" value={<Money value={expected} />} caption="Shops, employers and others" />
        <StatCard
          label="Needs attention"
          value={issues.length}
          caption={issues.length ? "See the list below" : "Everything adds up"}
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
                title: "Problem",
                width: 130,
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
                body="Tag money you give a person as Money Lent, then link what they pay back."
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

      <SectionCard
        title="Expected refunds"
        padded={false}
        extra={
          <label className="tx-hide-excluded">
            <Switch size="small" checked={showRefunds} onChange={setShowRefunds} />
            Show closed
          </label>
        }
      >
        <Table
          size="middle"
          rowKey={(status) => status.origin.id}
          dataSource={refunds}
          pagination={refunds.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
          onRow={(status) => ({ onClick: () => openBooking(status.origin.id), className: "tx-row" })}
          locale={{
            emptyText: (
              <EmptyState
                title="Nothing waiting to come back"
                body="Turn on To be reimbursed on a booking that a shop, your employer or someone else pays back."
              />
            ),
          }}
          columns={[
            {
              title: "Date",
              width: 88,
              render: (_, status) => formatDayShort(status.origin.valueDate || status.origin.bookingDate),
            },
            {
              title: "Booking",
              render: (_, status) => (
                <div>
                  <div className="tx-payee">{status.origin.counterparty || status.origin.bookingText}</div>
                  {status.origin.purpose ? <div className="tx-purpose">{status.origin.purpose}</div> : null}
                </div>
              ),
            },
            { title: "Expected", align: "right", width: 120, render: (_, status) => <Money value={status.lent} /> },
            { title: "Received", align: "right", width: 120, render: (_, status) => <Money value={status.repaid} /> },
            {
              title: "Open",
              align: "right",
              width: 120,
              render: (_, status) =>
                status.settled ? <span className="tx-muted">Closed</span> : <Money value={status.outstanding} />,
            },
          ]}
        />
      </SectionCard>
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
