import { useState } from "react";
import { Alert, Button, Checkbox, Table, Typography, Upload } from "antd";
import { InboxOutlined } from "@ant-design/icons";
import { formatDay } from "../lib/dates";
import { PageHeader } from "../ui/PageHeader";
import { Money } from "../ui/Money";
import { StatCard } from "../ui/StatCard";
import { SectionCard } from "../ui/SectionCard";
import { EmptyState } from "../ui/EmptyState";
import { findImportGap } from "../lib/importGap";
import type { ImportBatch, ImportPreviewRow, Transaction } from "../types";

const STATUS_LABEL: Record<ImportPreviewRow["status"], string> = {
  new: "New",
  duplicate: "Already here",
  soft: "Maybe the same",
  skip: "Left out",
};

export function ImportPage({
  imports,
  ledger = [],
  issueCount = 0,
  onOpenIssues,
  onPreview,
  onCommit,
}: {
  imports: ImportBatch[];
  ledger?: Transaction[];
  /** Lending and reimbursement problems in the ledger, shown after an import. */
  issueCount?: number;
  onOpenIssues?: () => void;
  onPreview: (fileName: string, csvText: string) => Promise<ImportPreviewRow[]>;
  onCommit: (fileName: string, csvText: string, includeSoft: boolean) => Promise<ImportBatch>;
}) {
  const [fileName, setFileName] = useState("");
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState<ImportPreviewRow[] | null>(null);
  const [includeSoft, setIncludeSoft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  async function handleFile(file: File) {
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    setResult("");
    setBusy(true);
    try {
      setPreview(await onPreview(file.name, text));
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Preview failed");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!csvText) return;
    setBusy(true);
    try {
      const batch = await onCommit(fileName, csvText, includeSoft);
      setResult(`Added ${batch.added} · already here ${batch.duplicates} · skipped ${batch.skipped}`);
      setPreview(null);
      setCsvText("");
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  const gap = preview ? findImportGap(preview, ledger) : null;
  const counts = preview
    ? {
        new: preview.filter((p) => p.status === "new").length,
        duplicate: preview.filter((p) => p.status === "duplicate").length,
        soft: preview.filter((p) => p.status === "soft").length,
        skip: preview.filter((p) => p.status === "skip").length,
      }
    : null;

  return (
    <>
      <PageHeader title="Import">
        CSV exports from Sparkasse, Volksbank, DKB and ING. Bookings you already have are skipped.
      </PageHeader>

      {result && (
        <Alert
          className="import-result"
          type={result.startsWith("Added") ? "success" : "error"}
          message={result}
        />
      )}

      {result.startsWith("Added") && issueCount > 0 && onOpenIssues && (
        <Alert
          className="import-result"
          type="info"
          message={`${issueCount} lending or reimbursement item${issueCount === 1 ? " needs" : "s need"} attention`}
          action={
            <Button size="small" onClick={onOpenIssues}>
              Review
            </Button>
          }
        />
      )}

      {gap && (
        <Alert
          className="import-result"
          type="warning"
          showIcon
          message="This file may leave a gap"
          description={`It starts on ${formatDay(gap.fileStarts)}, but your last import ended on ${formatDay(gap.lastImported)}. Bookings made in between are in neither file. Export a longer date range from your bank, starting on or before ${formatDay(gap.lastImported)}.`}
        />
      )}

      <SectionCard title="Add a CSV">
        <div className="import-drop">
          <Upload.Dragger
            accept=".csv,.CSV,text/csv"
            showUploadList={false}
            beforeUpload={(file) => {
              void handleFile(file);
              return false;
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">Drop your bank CSV here</p>
            <p className="ant-upload-hint">or click to choose a file{fileName ? ` · ${fileName}` : ""}</p>
          </Upload.Dragger>
        </div>
      </SectionCard>
      {counts && (
        <>
          <div className="stats-grid">
            <StatCard label="New" value={counts.new} caption="Will be added" />
            <StatCard label="Already here" value={counts.duplicate} caption="Skipped" />
            <StatCard label="Maybe the same" value={counts.soft} caption="Same date, amount and payee" />
            <StatCard label="Left out" value={counts.skip} caption="Rows without an amount" />
          </div>
          <SectionCard>
            <Button
              type="primary"
              style={{ marginRight: 12 }}
              loading={busy}
              disabled={counts.new + (includeSoft ? counts.soft : 0) === 0}
              onClick={() => void commit()}
            >
              Import {counts.new + (includeSoft ? counts.soft : 0)} booking{counts.new + (includeSoft ? counts.soft : 0) === 1 ? "" : "s"}
            </Button>
            {counts.soft > 0 && (
              <Checkbox checked={includeSoft} onChange={(e) => setIncludeSoft(e.target.checked)}>
                Also import the {counts.soft} that may be the same
              </Checkbox>
            )}
          </SectionCard>
          <SectionCard padded={false}>
            <Table
              size="middle"
              rowKey={(_, i) => String(i)}
              dataSource={preview!.slice(0, 80)}
              pagination={false}
              columns={[
                { title: "Status", width: 140, render: (_, item) => STATUS_LABEL[item.status] },
                {
                  title: "Date",
                  width: 120,
                  render: (_, item) => formatDay(item.row.valueDate || item.row.bookingDate),
                },
                {
                  title: "Payee",
                  render: (_, item) => (
                    <div>
                      <div className="tx-payee">{item.row.counterparty || item.row.bookingText}</div>
                      <div className="tx-purpose">{item.row.purpose.slice(0, 80)}</div>
                    </div>
                  ),
                },
                { title: "Amount", align: "right", width: 140, render: (_, item) => <Money value={item.row.amount} /> },
                { title: "Note", render: (_, item) => item.reason || "—" },
              ]}
            />
            {preview!.length > 80 && (
              <Typography.Paragraph type="secondary" style={{ padding: 12 }}>
                Showing the first 80 of {preview!.length} rows.
              </Typography.Paragraph>
            )}
          </SectionCard>
        </>
      )}

      <SectionCard title="Earlier imports" padded={false}>
        <Table
          size="middle"
          rowKey="id"
          dataSource={imports}
          pagination={false}
          locale={{ emptyText: <EmptyState title="No imports yet" body="Drop a CSV above to get started." /> }}
          columns={[
            { title: "File", dataIndex: "fileName" },
            { title: "When", render: (_, item) => new Date(item.importedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) },
            { title: "Added", dataIndex: "added" },
            { title: "Already here", dataIndex: "duplicates" },
            { title: "Skipped", dataIndex: "skipped" },
          ]}
        />
      </SectionCard>

    </>
  );
}
