import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Switch, Table } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { daysBetween, formatDayShort } from "../lib/dates";
import { allLoanOrigins, loanOriginStatus, originKind } from "../lib/lending";
import { withMonth } from "../hooks/useMonth";
import type { Transaction } from "../types";

/** Money a shop, employer or anyone else owes back: not loans to people. */
export function RefundsPage({ month, transactions }: { month: string; transactions: Transaction[] }) {
  const navigate = useNavigate();
  const [showRefunds, setShowRefunds] = useState(false);
  const all = useMemo(
    () =>
      allLoanOrigins(transactions)
        .filter((tx) => originKind(tx) === "back")
        .map((tx) => loanOriginStatus(tx, transactions))
        .sort((a, b) =>
          (b.origin.valueDate || b.origin.bookingDate).localeCompare(a.origin.valueDate || a.origin.bookingDate),
        ),
    [transactions],
  );
  const waiting = all.filter((s) => !s.settled);
  const refunds = showRefunds ? all : waiting;
  const oldest = waiting[waiting.length - 1];
  const oldestDays = oldest
    ? daysBetween(oldest.origin.valueDate || oldest.origin.bookingDate, new Date().toISOString().slice(0, 10))
    : 0;
  const expected = waiting.reduce((sum, s) => sum + s.outstanding, 0);

  function openBooking(id: string) {
    navigate(withMonth("/transactions", month, { open: id }));
  }

  return (
    <>
      <PageHeader title="Refunds">What shops, your employer or anyone else still owes you · across every month</PageHeader>

      <div className="stats-grid cols-3">
        <StatCard label="Still to come" value={<Money value={expected} />} caption={`${waiting.length} open`} />
        <StatCard label="Closed" value={all.length - waiting.length} caption="Fully refunded or written off" />
        <StatCard
          label="Waiting longest"
          value={oldest ? `${oldestDays} day${oldestDays === 1 ? "" : "s"}` : "—"}
          caption={oldest ? `${oldest.origin.counterparty || "Booking"} · ${formatDayShort(oldest.origin.valueDate || oldest.origin.bookingDate)}` : "Nothing open"}
        />
      </div>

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
                body="Turn on Expected refund on a booking that a shop, your employer or someone else pays back."
              />
            ),
          }}
          columns={[
            {
              title: "Date",
              width: 116,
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
