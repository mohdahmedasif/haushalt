import { useState } from "react";
import { Button, Table, Typography } from "antd";
import { formatEur } from "../lib/money";
import { formatDay, formatMonth } from "../lib/dates";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { monthlyAmount, type ContractCadence, type DetectedContract } from "../lib/contracts";

const CADENCE_LABEL: Record<ContractCadence, string> = {
  monthly: "Monthly",
  quarterly: "Every 3 months",
  yearly: "Yearly",
  irregular: "Irregular",
};

export function ContractsPage({
  contracts,
  provider,
  onRefresh,
  busy,
}: {
  contracts: DetectedContract[];
  provider: string;
  onRefresh: () => Promise<void>;
  busy: boolean;
}) {
  const [showAnalyze, setShowAnalyze] = useState(false);
  const active = contracts
    .filter((c) => c.status === "active")
    .sort((a, b) => (a.nextExpected ?? "9").localeCompare(b.nextExpected ?? "9"));
  const payments = active.filter((c) => c.typicalAmount < 0);
  const incoming = active.filter((c) => c.typicalAmount >= 0);
  const paused = contracts.filter((c) => c.status === "paused");
  const ended = contracts.filter((c) => c.status === "ended");
  const perMonth = payments.reduce((sum, c) => sum + monthlyAmount(c), 0);
  const today = new Date().toISOString().slice(0, 10);
  const soonest = payments.find((c) => c.nextExpected && c.nextExpected >= today);

  return (
    <>
      <PageHeader
        title="Contracts"
        extra={
          <Button
            type="primary"
            loading={busy}
            onClick={() => {
              void onRefresh().then(() => setShowAnalyze(true));
            }}
          >
            Refresh
          </Button>
        }
      >
        Regular payments found in your bookings{showAnalyze ? ` · names from ${provider}` : ""}
      </PageHeader>
      <div className="page-hero cols-3">
        <div className="hero-panel">
          <div className="stat-label">Every month</div>
          <div className="stat-value hero">
            <Money value={perMonth} />
          </div>
          <div className="stat-caption">{formatEur(Math.abs(perMonth) * 12)} a year</div>
        </div>
        <StatCard
          label="Running"
          value={payments.length}
          caption={[paused.length && `${paused.length} paused`, ended.length && `${ended.length} ended`].filter(Boolean).join(" · ")}
        />
        <StatCard
          label="Next payment"
          value={soonest?.nextExpected ? formatDay(soonest.nextExpected) : "—"}
          caption={soonest?.name}
        />
      </div>
      {contracts.length === 0 && (
        <SectionCard>
          <EmptyState title="No contracts found" body="Import bookings first, then press Refresh." />
        </SectionCard>
      )}
      <Section title={`Payments (${payments.length})`} rows={payments} />
      <Section title={`Money coming in (${incoming.length})`} rows={incoming} />
      <Section title={`Paused (${paused.length})`} rows={paused} />
      <Section title={`Ended (${ended.length})`} rows={ended} />
    </>
  );
}

function Section({ title, rows }: { title: string; rows: DetectedContract[] }) {
  if (!rows.length) return null;
  return (
    <SectionCard title={title} padded={false}>
      <Table
        size="middle"
        rowKey="id"
        pagination={false}
        dataSource={rows}
        columns={[
          {
            title: "Contract",
            render: (_, c) => (
              <div>
                <div className="tx-payee">{c.name}</div>
                <Typography.Text type="secondary">
                  {[
                    c.vendor !== c.name && c.vendor,
                    `${c.count} booking${c.count === 1 ? "" : "s"} since ${formatMonth(c.firstDate.slice(0, 7))}`,
                    c.ai?.provider !== "local-pattern-model" && c.ai?.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Typography.Text>
              </div>
            ),
          },
          { title: "How often", width: 130, render: (_, c) => CADENCE_LABEL[c.cadence] },
          { title: "Usually", align: "right", width: 140, render: (_, c) => <Money value={c.typicalAmount} /> },
          { title: "Last", width: 130, render: (_, c) => formatDay(c.lastDate) },
          { title: "Next", width: 130, render: (_, c) => (c.nextExpected ? formatDay(c.nextExpected) : "—") },
        ]}
      />
    </SectionCard>
  );
}
