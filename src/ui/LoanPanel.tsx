import { useMemo, useState } from "react";
import { Button, Select, Switch } from "antd";
import { formatDayShort } from "../lib/dates";
import {
  acceptsLateReimbursement,
  addLinkPatch,
  allocateRepayment,
  candidateReturnBookings,
  linkedAmount,
  linkPaybackPatch,
  loanOriginStatus,
  openOriginsForAttach,
  originKind,
  originMatchesIncoming,
  paybackLinks,
  reimbursePatch,
  unlinkedRest,
  unlinkPatch,
  type LoanOriginStatus,
} from "../lib/lending";
import { formatEur } from "../lib/money";
import type { Person, Transaction } from "../types";

type Patch = (id: string, patch: Partial<Transaction>) => Promise<void>;

export function LoanPanel({
  tx,
  ledger,
  people,
  onPatch,
}: {
  tx: Transaction;
  ledger: Transaction[];
  people: Person[];
  onPatch: Patch;
}) {
  if (tx.amount < 0) return <Reimbursable tx={tx} ledger={ledger} onPatch={onPatch} />;
  if (tx.amount <= 0) return null;
  const linked = paybackLinks(tx).filter((link) => ledger.some((row) => row.id === link.originId));
  const rest = unlinkedRest(tx);
  const linkedIds = new Set(linked.map((link) => link.originId));
  const openHits =
    rest > 0.005
      ? openOriginsForAttach(tx, people, ledger, undefined, true).filter((hit) => !linkedIds.has(hit.origin.id))
      : [];
  if (!linked.length && !openHits.length) return null;
  return (
    <>
      {linked.length > 0 && <LinkedPayback tx={tx} ledger={ledger} onPatch={onPatch} />}
      {openHits.length > 0 && (
        <LinkToOrigin tx={tx} rest={rest} openHits={openHits} ledger={ledger} people={people} onPatch={onPatch} />
      )}
    </>
  );
}

function Reimbursable({ tx, ledger, onPatch }: { tx: Transaction; ledger: Transaction[]; onPatch: Patch }) {
  const total = Math.abs(tx.amount);
  const status = loanOriginStatus(tx, ledger);
  const isLoan = originKind(tx) === "lent";
  const on = status.lent > 0;
  const base = isLoan ? status.lent : total;
  const percent = base > 0 ? Math.min(100, (status.repaid / base) * 100) : 0;
  const full = status.repaid >= base - 0.004 && status.repaid > 0;

  const state = full ? "done" : status.settled ? "closed" : "open";
  const pill = isLoan
    ? full
      ? "Fully paid back"
      : `${formatEur(status.outstanding)} to go`
    : full
      ? "Fully refunded"
      : status.settled
        ? "Closed"
        : "Open";

  return (
    <section className="booking-panel mb-panel">
      <div className="mb-head">
        <span className="booking-label">{isLoan ? "Lent" : "Expected refund"}</span>
        {!isLoan && (
          <Switch
            size="small"
            checked={on}
            onChange={(checked) => void onPatch(tx.id, reimbursePatch(checked ? total : 0))}
          />
        )}
      </div>

      {on && (
        <>
          <div className="mb-summary">
            <div className="mb-figures">
              <span className="mb-back money">{formatEur(status.repaid)}</span>
              <span className="mb-of">
                of {formatEur(base)} {isLoan ? "paid back" : "back"}
              </span>
            </div>
            <div className="mb-bar">
              <span style={{ width: `${percent}%` }} />
            </div>
            <div className="mb-status">
              <span className={`mb-pill ${state}`}>{pill}</span>
              {!isLoan && status.settled && !full && (
                <span className="mb-note">
                  You paid <span className="money">{formatEur(total - status.repaid)}</span>
                </span>
              )}
              <span className="mb-spacer" />
              {!isLoan && !status.settled && status.repaid > 0 && (
                <Button size="small" onClick={() => void onPatch(tx.id, reimbursePatch(status.repaid))}>
                  Close
                </Button>
              )}
              {!isLoan && status.settled && !full && (
                <Button size="small" type="link" onClick={() => void onPatch(tx.id, reimbursePatch(total))}>
                  Reopen
                </Button>
              )}
            </div>
          </div>

          {status.installments.length > 0 && (
            <ul className="mb-list">
              {status.installments.map((row) => (
                <li key={row.id}>
                  <span className="mb-date">{formatDayShort(row.valueDate || row.bookingDate)}</span>
                  <span className="mb-who">{row.counterparty || "Incoming"}</span>
                  <span className="mb-amount money">
                    +{formatEur(linkedAmount(row, tx.id))}
                    {linkedAmount(row, tx.id) < row.amount - 0.005 ? (
                      <span className="mb-of"> of {formatEur(row.amount)}</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className="mb-unlink"
                    title="Unlink"
                    onClick={() => void onPatch(row.id, unlinkPatch(row, tx.id, ledger))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}

          {(!status.settled || acceptsLateReimbursement(status)) && (
            <LinkIncoming origin={tx} ledger={ledger} outstanding={status.outstanding} onPatch={onPatch} />
          )}
        </>
      )}
    </section>
  );
}

function LinkIncoming({
  origin,
  ledger,
  outstanding,
  onPatch,
}: {
  origin: Transaction;
  ledger: Transaction[];
  outstanding: number;
  onPatch: Patch;
}) {
  const candidates = useMemo(() => {
    const all = candidateReturnBookings(origin, ledger);
    const target = outstanding > 0 ? outstanding : Math.abs(origin.amount);
    return [...all].sort((a, b) => {
      const am = originMatchesIncoming(origin, a, []) ? 0 : 1;
      const bm = originMatchesIncoming(origin, b, []) ? 0 : 1;
      if (am !== bm) return am - bm;
      return Math.abs(a.amount - target) - Math.abs(b.amount - target);
    });
  }, [origin, ledger, outstanding]);
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  const selectedId = candidates.some((row) => row.id === pickedId) ? pickedId : undefined;

  if (!candidates.length) return <p className="mb-empty">No incoming money to link yet.</p>;

  return (
    <div className="mb-link">
      <Select
        showSearch
        allowClear
        optionFilterProp="label"
        value={selectedId}
        onChange={setPickedId}
        placeholder="Link incoming money · search payee or amount"
        popupMatchSelectWidth={false}
        options={candidates.map((row) => ({
          value: row.id,
          label: `${formatDayShort(row.valueDate || row.bookingDate)} · ${row.counterparty || "Incoming"} · ${formatEur(row.amount)}`,
        }))}
      />
      <Button
        type="primary"
        disabled={!selectedId}
        onClick={() => {
          const incoming = candidates.find((row) => row.id === selectedId);
          if (!incoming) return;
          const free = unlinkedRest(incoming);
          // A loan takes what is still open; a refund can take the whole rest.
          const amount = originKind(origin) === "lent" && outstanding > 0 ? Math.min(free, outstanding) : free;
          void onPatch(incoming.id, addLinkPatch(incoming, origin, amount, ledger));
        }}
      >
        Link
      </Button>
    </div>
  );
}

function LinkedPayback({ tx, ledger, onPatch }: { tx: Transaction; ledger: Transaction[]; onPatch: Patch }) {
  const links = paybackLinks(tx)
    .map((link) => ({ link, origin: ledger.find((row) => row.id === link.originId) }))
    .filter((row): row is { link: (typeof row)["link"]; origin: Transaction } => Boolean(row.origin));
  const allLent = links.every(({ origin }) => originKind(origin) === "lent");
  const several = links.length > 1;
  return (
    <section className="booking-panel mb-panel">
      <div className="mb-head">
        <span className="booking-label">
          {allLent ? "Paid back" : "Refunded"}
          {several ? ` · ${links.length} bookings` : ""}
        </span>
        {!several && (
          <Button size="small" type="link" onClick={() => void onPatch(tx.id, unlinkPatch(tx, links[0].origin.id, ledger))}>
            Unlink
          </Button>
        )}
      </div>
      {links.map(({ link, origin }) => {
        const isLoan = originKind(origin) === "lent";
        return (
          <div key={origin.id} className="mb-linked">
            <div className="mb-origin">
              <span className="mb-date">{formatDayShort(origin.valueDate || origin.bookingDate)}</span>
              <span className="mb-who">{origin.counterparty || "Booking"}</span>
              <span className="money">
                {several ? `${formatEur(link.amount)} of ` : ""}
                {formatEur(Math.abs(origin.amount))}
              </span>
              {several && (
                <button
                  type="button"
                  className="mb-unlink"
                  title="Unlink this booking"
                  onClick={() => void onPatch(tx.id, unlinkPatch(tx, origin.id, ledger))}
                >
                  ×
                </button>
              )}
            </div>
            <OriginProgress status={loanOriginStatus(origin, ledger)} isLoan={isLoan} />
          </div>
        );
      })}
    </section>
  );
}

function OriginProgress({ status, isLoan }: { status: LoanOriginStatus; isLoan: boolean }) {
  const base = isLoan ? status.lent : Math.abs(status.origin.amount);
  const percent = base > 0 ? Math.min(100, (status.repaid / base) * 100) : 0;
  return (
    <div className="mb-summary compact">
      <div className="mb-bar">
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="mb-status">
        <span className="mb-of">
          {formatEur(status.repaid)} of {formatEur(base)} {isLoan ? "paid back" : "back"}
        </span>
        <span className="mb-spacer" />
        {status.repaid >= base - 0.004 ? (
          <span className="mb-pill done">{isLoan ? "Fully paid back" : "Fully refunded"}</span>
        ) : status.outstanding > 0.005 ? (
          <span className="mb-pill open">{formatEur(status.outstanding)} to go</span>
        ) : (
          <span className="mb-pill closed">Closed</span>
        )}
      </div>
    </div>
  );
}

function LinkToOrigin({
  tx,
  rest,
  openHits,
  ledger,
  people,
  onPatch,
}: {
  tx: Transaction;
  rest: number;
  openHits: LoanOriginStatus[];
  ledger: Transaction[];
  people: Person[];
  onPatch: Patch;
}) {
  const [originId, setOriginId] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const selectedId = openHits.some((hit) => hit.origin.id === originId) ? originId : undefined;
  const partly = paybackLinks(tx).length > 0;
  // Open loans to whoever sent this money: one payment can settle several of them.
  const senderLoans = openHits.filter(
    (hit) => originKind(hit.origin) === "lent" && hit.outstanding > 0.005 && originMatchesIncoming(hit.origin, tx, people),
  );
  const spread = senderLoans.length > 1 ? allocateRepayment(rest, senderLoans) : [];
  const groups = (
    [
      { label: "Lent to people", kind: "lent" as const },
      { label: "Expected refunds", kind: "back" as const },
    ] as const
  )
    .map((group) => ({
      label: group.label,
      options: openHits
        .filter((hit) => originKind(hit.origin) === group.kind)
        .map((hit) => ({
          value: hit.origin.id,
          label: `${formatDayShort(hit.origin.valueDate || hit.origin.bookingDate)} · ${hit.origin.counterparty || "—"} · ${
            group.kind === "lent" ? `${formatEur(hit.outstanding)} open` : formatEur(Math.abs(hit.origin.amount))
          }`,
        })),
    }))
    .filter((group) => group.options.length);

  // Most money coming in pays nothing back: keep this to a small link until asked,
  // unless it is already partly linked or the sender has open loans.
  if (!open && !partly && !senderLoans.length) {
    return (
      <Button type="link" size="small" className="mb-open-link" onClick={() => setOpen(true)}>
        Pays back a loan or refund?
      </Button>
    );
  }

  return (
    <section className="booking-panel mb-panel">
      <div className="mb-head">
        <span className="booking-label">
          {partly ? `${formatEur(rest)} not linked yet` : "Paid back or reimbursed?"}
        </span>
      </div>
      {spread.length > 1 && (
        <div className="mb-spread">
          <span className="mb-of">
            Covers {spread.length} open loans, oldest first:{" "}
            {spread
              .map((link) => {
                const origin = ledger.find((row) => row.id === link.originId);
                return `${formatEur(link.amount)} (${formatDayShort(origin?.valueDate || origin?.bookingDate || "")})`;
              })
              .join(", ")}
          </span>
          <Button
            size="small"
            type="primary"
            onClick={() => void onPatch(tx.id, linkPaybackPatch([...paybackLinks(tx), ...spread], ledger))}
          >
            Link all
          </Button>
        </div>
      )}
      <div className="mb-link">
        <Select
          showSearch
          allowClear
          optionFilterProp="label"
          value={selectedId}
          onChange={setOriginId}
          placeholder="Pick the booking it pays back"
          popupMatchSelectWidth={false}
          options={groups}
        />
        <Button
          type={spread.length > 1 ? "default" : "primary"}
          disabled={!selectedId}
          onClick={() => {
            const hit = openHits.find((row) => row.origin.id === selectedId);
            if (!hit) return;
            const lent = originKind(hit.origin) === "lent";
            const amount = lent && hit.outstanding > 0 ? Math.min(rest, hit.outstanding) : rest;
            void onPatch(tx.id, addLinkPatch(tx, hit.origin, amount, ledger));
          }}
        >
          Link
        </Button>
      </div>
    </section>
  );
}
