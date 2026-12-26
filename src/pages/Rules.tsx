import { useState } from "react";
import { Alert, Button, Input, Popconfirm, Select, Table, Typography } from "antd";
import { PageHeader } from "../ui/PageHeader";
import { SectionCard } from "../ui/SectionCard";
import { StatCard } from "../ui/StatCard";
import { CategoryTag } from "../ui/CategoryTag";
import { EmptyState } from "../ui/EmptyState";
import type { Category, CategoryRule } from "../types";

export function RulesPage({
  rules,
  categories,
  uncategorizedCount,
  onAdd,
  onDelete,
  onApply,
}: {
  rules: CategoryRule[];
  categories: Category[];
  uncategorizedCount: number;
  onAdd: (rule: { categoryId: string; field: CategoryRule["field"]; value: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onApply: () => Promise<{ scanned: number; applied: number }>;
}) {
  const [categoryId, setCategoryId] = useState<string>();
  const [field, setField] = useState<CategoryRule["field"]>("counterparty");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const shown = query
    ? rules.filter((r) =>
        `${r.value} ${categories.find((c) => c.id === r.categoryId)?.name ?? ""}`.toLowerCase().includes(query),
      )
    : rules;
  const learned = rules.filter((r) => r.learned).length;

  async function apply() {
    setBusy(true);
    setResult(null);
    try {
      const next = await onApply();
      setResult({
        ok: true,
        text: `Tagged ${next.applied} of ${next.scanned} untagged booking${next.scanned === 1 ? "" : "s"}.`,
      });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : "Could not apply rules" });
    } finally {
      setBusy(false);
    }
  }

  async function addRule() {
    if (!value.trim() || !categoryId) return;
    setResult(null);
    try {
      await onAdd({ categoryId, field, value: value.trim() });
      setValue("");
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : "Could not save the rule" });
    }
  }

  return (
    <>
      <PageHeader
        title="Rules"
        extra={
          <Button type="primary" disabled={uncategorizedCount === 0} loading={busy} onClick={() => void apply()}>
            Apply to untagged ({uncategorizedCount})
          </Button>
        }
      >
        New bookings get their category from these. Tagging a booking adds a rule for that payee.
      </PageHeader>
      {result && <Alert type={result.ok ? "success" : "error"} message={result.text} style={{ marginBottom: 16 }} />}
      <div className="page-hero cols-3">
        <div className="hero-panel">
          <div className="stat-label">Needs a category</div>
          <div className="stat-value hero">{uncategorizedCount}</div>
          <div className="stat-caption">
            {uncategorizedCount ? "Across every month" : "Everything has a category"}
          </div>
        </div>
        <StatCard
          label="Yours"
          value={learned}
          caption="Learned or added by you"
        />
        <StatCard
          label="Built-in"
          value={rules.length - learned}
        />
      </div>
      <SectionCard title="Add a rule">
        <div className="compact-form-grid">
          <Select
            value={field}
            onChange={setField}
            options={[
              { value: "counterparty", label: "Payee contains" },
              { value: "purpose", label: "Purpose contains" },
              { value: "iban", label: "IBAN contains" },
              { value: "bookingText", label: "Booking text contains" },
            ]}
          />
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. Amazon"
            onPressEnter={() => void addRule()}
          />
          <Select
            value={categoryId}
            onChange={setCategoryId}
            placeholder="Category"
            showSearch
            optionFilterProp="label"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Button type="primary" disabled={!value.trim() || !categoryId} onClick={() => void addRule()}>
            Save rule
          </Button>
        </div>
      </SectionCard>
      <SectionCard
        title={`Rules (${rules.length})`}
        padded={false}
        extra={
          <Input
            allowClear
            size="small"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a rule"
            style={{ width: 200 }}
          />
        }
      >
        <Table
          size="middle"
          rowKey="id"
          dataSource={shown}
          pagination={shown.length > 40 ? { pageSize: 40, showSizeChanger: false } : false}
          locale={{ emptyText: query ? <EmptyState title="No rule matches" body="Try a shorter word." /> : <EmptyState title="No rules yet" body="Add one above." /> }}
          columns={[
            {
              title: "When",
              render: (_, r) => `${fieldLabel(r.field)} contains “${r.value}”`,
            },
            {
              title: "Category",
              render: (_, r) => {
                const cat = categories.find((c) => c.id === r.categoryId);
                return cat ? <CategoryTag name={cat.name} color={cat.color} /> : r.categoryId;
              },
            },
            {
              title: "Source",
              render: (_, r) => (
                <Typography.Text type="secondary">{r.learned ? "Yours" : "Built-in"}</Typography.Text>
              ),
            },
            {
              title: "",
              width: 90,
              render: (_, r) => (
                <Popconfirm title="Delete this rule?" onConfirm={() => void onDelete(r.id)}>
                  <Button type="link" danger size="small">
                    Delete
                  </Button>
                </Popconfirm>
              ),
            },
          ]}
        />
      </SectionCard>
    </>
  );
}

function fieldLabel(field: CategoryRule["field"]): string {
  switch (field) {
    case "counterparty":
      return "Payee";
    case "purpose":
      return "Purpose";
    case "iban":
      return "IBAN";
    case "bookingText":
      return "Booking text";
  }
}
