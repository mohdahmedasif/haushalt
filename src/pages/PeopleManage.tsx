import { useMemo, useState } from "react";
import { Alert, AutoComplete, Button, DatePicker, Input, InputNumber, Modal, Select, Table } from "antd";
import dayjs from "dayjs";
import { SectionCard } from "../ui/SectionCard";
import { Money } from "../ui/Money";
import { EmptyState } from "../ui/EmptyState";
import { formatDayShort } from "../lib/dates";
import { lastDayBeforeBooks } from "../lib/importGap";
import { formatEur, round2 } from "../lib/money";
import {
  allLoanOrigins,
  allocateRepayment,
  linkPaybackPatch,
  loanOriginStatus,
  originKind,
  paybackLinks,
  personShare,
  unlinkedRest,
  type LendingRow,
} from "../lib/lending";
import type { Person, Transaction } from "../types";

type PersonEdit = Partial<Pick<Person, "name" | "aliases" | "ibans" | "notes">>;

export interface PeopleActions {
  onAdd: (name: string) => Promise<Person>;
  onAddOldLoan: (body: { personId: string; amount: number; date: string; note: string }) => Promise<void>;
  onUpdate: (id: string, patch: PersonEdit) => Promise<void>;
  onDelete: (id: string, moveTo?: string) => Promise<void>;
  onPatch: (id: string, patch: Partial<Transaction>) => Promise<void>;
}

/** Bank spellings that differ from the name in more than capitals or spaces. */
function otherNames(person: Person): string[] {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
  const seen = new Set([plain(person.name)]);
  return person.aliases.filter((alias) => !seen.has(plain(alias)) && Boolean(seen.add(plain(alias))));
}

interface PersonRow {
  person: Person;
  loan?: LendingRow;
}

export function ManagePeople({
  people,
  lending,
  transactions,
  actions,
  onOpen,
}: {
  people: Person[];
  lending: LendingRow[];
  transactions: Transaction[];
  actions: PeopleActions;
  onOpen: (id: string) => void;
}) {
  const [editing, setEditing] = useState<Person | null>(null);
  const [linking, setLinking] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingLoan, setAddingLoan] = useState(false);
  // Everyone once: who owes the most first, then settled loans, then people without any.
  const rows = useMemo(() => {
    const loans = new Map(lending.map((row) => [row.person.id, row]));
    return people
      .filter((person) => person.role !== "self" || loans.has(person.id))
      .map((person) => ({ person, loan: loans.get(person.id) }))
      .sort(
        (a, b) =>
          (b.loan?.outstanding ?? -1) - (a.loan?.outstanding ?? -1) || a.person.name.localeCompare(b.person.name),
      );
  }, [people, lending]);
  const none = <span className="tx-muted">—</span>;

  return (
    <SectionCard
      title="Everyone"
      padded={false}
      extra={
        <span className="people-actions">
          <Button size="small" onClick={() => setAddingLoan(true)}>
            Add old loan
          </Button>
          <Button size="small" type="primary" onClick={() => setAdding(true)}>
            Add person
          </Button>
        </span>
      }
    >
      <Table<PersonRow>
        size="middle"
        rowKey={(row) => row.person.id}
        dataSource={rows}
        pagination={rows.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
        locale={{ emptyText: <EmptyState title="Nobody here yet" body="Add someone you lend money to." /> }}
        rowClassName={(row) => (row.loan ? "tx-row" : "")}
        expandable={{
          expandRowByClick: true,
          rowExpandable: (row) => Boolean(row.loan),
          expandedRowRender: ({ loan }) => loan && <PersonTimeline row={loan} onOpen={onOpen} />,
        }}
        columns={[
          {
            title: "Person",
            render: (_, { person }) => (
              <div>
                <div className="tx-payee">{person.name}</div>
                {otherNames(person).length > 0 && <div className="tx-purpose">{otherNames(person).join(", ")}</div>}
              </div>
            ),
          },
          { title: "Lent", align: "right", width: 120, render: (_, { loan }) => (loan ? formatEur(loan.lent) : none) },
          {
            title: "Paid back",
            align: "right",
            width: 120,
            render: (_, { loan }) => (loan?.repaid ? formatEur(loan.repaid) : none),
          },
          {
            title: "Still owes you",
            align: "right",
            width: 150,
            render: (_, { loan }) =>
              !loan ? (
                none
              ) : loan.outstanding > 0.005 ? (
                <div className="people-open">
                  <Money value={loan.outstanding} />
                  {loan.repaid > 0 && (
                    <div className="mb-bar" title={`${Math.round((loan.repaid / loan.lent) * 100)}% paid back`}>
                      <span style={{ width: `${Math.min(100, (loan.repaid / loan.lent) * 100)}%` }} />
                    </div>
                  )}
                </div>
              ) : (
                <span className="mb-pill done">All paid back</span>
              ),
          },
          {
            title: "",
            width: 200,
            align: "right",
            render: (_, { person }) => (
              <span className="people-actions" onClick={(e) => e.stopPropagation()}>
                <Button size="small" onClick={() => setLinking(person)}>
                  Link bookings
                </Button>
                <Button size="small" type="link" onClick={() => setEditing(person)}>
                  Edit
                </Button>
              </span>
            ),
          },
        ]}
      />
      {addingLoan && (
        <AddOldLoan
          people={people.filter((person) => person.role !== "self")}
          latest={lastDayBeforeBooks(transactions)}
          actions={actions}
          onClose={() => setAddingLoan(false)}
          onSaved={(person) => {
            setAddingLoan(false);
            setLinking(person);
          }}
        />
      )}
      {adding && (
        <AddPerson
          onCancel={() => setAdding(false)}
          onSave={async (name) => {
            const person = await actions.onAdd(name);
            setAdding(false);
            setEditing(person);
          }}
        />
      )}
      {editing && (
        <EditPerson
          person={editing}
          people={people}
          bookings={lending.find((row) => row.person.id === editing.id)?.lines.length ?? 0}
          actions={actions}
          onClose={() => setEditing(null)}
        />
      )}
      {linking && (
        <LinkBookings
          person={people.find((p) => p.id === linking.id) ?? linking}
          transactions={transactions}
          onPatch={actions.onPatch}
          onClose={() => setLinking(null)}
        />
      )}
    </SectionCard>
  );
}

function PersonTimeline({ row, onOpen }: { row: LendingRow; onOpen: (id: string) => void }) {
  let running = 0;
  const lines = row.lines.map((line) => {
    running += line.direction === "lent" ? line.amount : -line.amount;
    return { ...line, running: round2(running) };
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

function AddPerson({ onCancel, onSave }: { onCancel: () => void; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      title="Add person"
      okText="Add"
      okButtonProps={{ disabled: !name.trim(), loading: busy }}
      onCancel={onCancel}
      onOk={async () => {
        setBusy(true);
        try {
          await onSave(name.trim());
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
    </Modal>
  );
}

function AddOldLoan({
  people,
  latest,
  actions,
  onClose,
  onSaved,
}: {
  people: Person[];
  latest: string | null;
  actions: PeopleActions;
  onClose: () => void;
  onSaved: (person: Person) => void;
}) {
  const lastDay = dayjs(latest ?? undefined);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(lastDay);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wanted = name.trim().toLowerCase();
  const known = people.find((person) => person.name.toLowerCase() === wanted);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const person = known ?? (await actions.onAdd(name.trim()));
      await actions.onAddOldLoan({
        personId: person.id,
        amount: amount ?? 0,
        date: date.format("YYYY-MM-DD"),
        note: note.trim(),
      });
      onSaved(person);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Add old loan"
      okText="Save and link paybacks"
      okButtonProps={{ disabled: !wanted || !amount, loading: busy }}
      onCancel={onClose}
      onOk={() => void save()}
    >
      <div className="person-form">
        <p className="mb-of">
          Money you lent before your first bank booking here. It counts as owed to you and doesn't change your bank, cash
          or spending.
        </p>
        <label>
          <span className="booking-label">Lent to</span>
          <AutoComplete
            autoFocus
            value={name}
            onChange={setName}
            options={people
              .filter((person) => person.name.toLowerCase().includes(wanted))
              .map((person) => ({ value: person.name }))}
            placeholder="Pick someone or type a new name"
          />
        </label>
        <label>
          <span className="booking-label">Amount still owed</span>
          <InputNumber
            value={amount}
            onChange={setAmount}
            min={0.01}
            precision={2}
            decimalSeparator=","
            prefix="€"
            style={{ width: "100%" }}
          />
        </label>
        <label>
          <span className="booking-label">Date, roughly</span>
          <DatePicker
            value={date}
            onChange={(value) => value && setDate(value)}
            maxDate={lastDay}
            format="DD MMM YYYY"
            allowClear={false}
            style={{ width: "100%" }}
          />
        </label>
        <label>
          <span className="booking-label">Note</span>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What it was for" />
        </label>
        {error && <Alert type="error" message={error} />}
      </div>
    </Modal>
  );
}

function EditPerson({
  person,
  people,
  bookings,
  actions,
  onClose,
}: {
  person: Person;
  people: Person[];
  bookings: number;
  actions: PeopleActions;
  onClose: () => void;
}) {
  const [name, setName] = useState(person.name);
  const [aliases, setAliases] = useState(person.aliases.filter((alias) => alias !== person.name));
  const [ibans, setIbans] = useState(person.ibans);
  const [notes, setNotes] = useState(person.notes);
  const [moveTo, setMoveTo] = useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const others = people.filter((p) => p.id !== person.id && p.role !== "self");

  async function save() {
    setBusy(true);
    try {
      await actions.onUpdate(person.id, { name: name.trim(), aliases: [name.trim(), ...aliases], ibans, notes });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await actions.onDelete(person.id, moveTo);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title={person.name}
      onCancel={onClose}
      footer={
        confirmDelete ? (
          <div className="person-delete">
            <span>
              {bookings
                ? `${bookings} ${bookings === 1 ? "loan or payback belongs" : "loans and paybacks belong"} to ${person.name}. Move to:`
                : `Delete ${person.name}?`}
            </span>
            {bookings > 0 && (
              <Select
                size="small"
                allowClear
                placeholder="Nobody"
                value={moveTo}
                onChange={setMoveTo}
                popupMatchSelectWidth={false}
                options={others.map((p) => ({ value: p.id, label: p.name }))}
              />
            )}
            <Button size="small" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button size="small" danger type="primary" loading={busy} onClick={() => void remove()}>
              Delete
            </Button>
          </div>
        ) : (
          <div className="person-footer">
            <Button danger onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
            <span className="mb-spacer" />
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" loading={busy} disabled={!name.trim()} onClick={() => void save()}>
              Save
            </Button>
          </div>
        )
      }
    >
      <div className="person-form">
        <label>
          <span className="booking-label">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span className="booking-label">Also shows up as</span>
          <Select
            mode="tags"
            value={aliases}
            onChange={setAliases}
            open={false}
            tokenSeparators={[","]}
            placeholder="Other names on bank bookings, e.g. a nickname"
          />
        </label>
        <label>
          <span className="booking-label">IBAN</span>
          <Select mode="tags" value={ibans} onChange={setIbans} open={false} tokenSeparators={[",", " "]} placeholder="Their account, if you know it" />
        </label>
        <label>
          <span className="booking-label">Notes</span>
          <Input.TextArea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <p className="mb-of">New bookings with one of these names or IBANs are matched to {name.trim() || "this person"}.</p>
      </div>
    </Modal>
  );
}

function LinkBookings({
  person,
  transactions,
  onPatch,
  onClose,
}: {
  person: Person;
  transactions: Transaction[];
  onPatch: (id: string, patch: Partial<Transaction>) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // This person's loans that still have money open, oldest first when a payment is spread.
  const openLoans = useMemo(
    () =>
      allLoanOrigins(transactions)
        .filter((origin) => originKind(origin) === "lent" && personShare(origin, person) > 0)
        .map((origin) => loanOriginStatus(origin, transactions))
        .filter((status) => status.outstanding > 0.005),
    [transactions, person],
  );
  const owed = openLoans.reduce((sum, status) => sum + status.outstanding, 0);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter((tx) => !tx.excluded && tx.amount !== 0)
      .filter((tx) => {
        if (!q) return true;
        const text = `${tx.counterparty} ${tx.purpose} ${tx.notes} ${tx.bookingText}`.toLowerCase();
        const amount = Math.abs(tx.amount).toFixed(2);
        return text.includes(q) || amount.includes(q.replace(",", "."));
      })
      .slice(0, 60);
  }, [transactions, query]);

  async function run(tx: Transaction, patch: Partial<Transaction>) {
    setBusyId(tx.id);
    try {
      await onPatch(tx.id, patch);
    } finally {
      setBusyId(null);
    }
  }

  function action(tx: Transaction) {
    const mine = tx.loanPersonId === person.id || tx.splits.some((line) => line.personId === person.id);
    if (tx.amount < 0) {
      if (mine && (tx.categoryId === "loan_out" || tx.splits.some((l) => l.categoryId === "loan_out"))) {
        return <span className="tx-muted">Lent</span>;
      }
      if (tx.splits.length) return <span className="tx-muted">Split · open it</span>;
      return (
        <Button size="small" loading={busyId === tx.id} onClick={() => void run(tx, { categoryId: "loan_out", loanPersonId: person.id })}>
          Lent to {person.name.split(" ")[0]}
        </Button>
      );
    }
    const rest = unlinkedRest(tx);
    if (paybackLinks(tx).length && rest <= 0.005) {
      return <span className="tx-muted">{mine ? "Paid back" : "Already linked"}</span>;
    }
    if (!openLoans.length) return <span className="tx-muted">Nothing open</span>;
    return (
      <Button
        size="small"
        loading={busyId === tx.id}
        onClick={() => {
          const links = [...paybackLinks(tx), ...allocateRepayment(rest, openLoans)];
          void run(tx, { ...linkPaybackPatch(links, transactions), loanPersonId: person.id });
        }}
      >
        Paid back
      </Button>
    );
  }

  return (
    <Modal open title={`Link bookings to ${person.name}`} footer={null} onCancel={onClose} width={760}>
      <p className="mb-of">
        Money you sent becomes Lent Out to {person.name}. Money they sent pays back their open loans, oldest first
        {owed > 0 ? ` (${openLoans.length} open, ` : ""}
        {owed > 0 ? <Money value={owed} /> : null}
        {owed > 0 ? ")" : ""}.
      </p>
      <Input.Search
        allowClear
        autoFocus
        placeholder="Search payee, purpose, note or amount"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ margin: "8px 0 12px" }}
      />
      <Table<Transaction>
        size="small"
        rowKey="id"
        dataSource={rows}
        pagination={false}
        scroll={{ y: 420 }}
        columns={[
          { title: "Date", width: 112, render: (_, tx) => formatDayShort(tx.valueDate || tx.bookingDate) },
          {
            title: "Booking",
            render: (_, tx) => (
              <div>
                <div className="tx-payee">{tx.counterparty || tx.bookingText || "—"}</div>
                <div className="tx-purpose">{tx.notes || tx.purpose}</div>
              </div>
            ),
          },
          { title: "Amount", align: "right", width: 110, render: (_, tx) => <Money value={tx.amount} /> },
          { title: "", align: "right", width: 150, render: (_, tx) => action(tx) },
        ]}
      />
    </Modal>
  );
}
