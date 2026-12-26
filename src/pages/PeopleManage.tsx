import { useMemo, useState } from "react";
import { Button, Input, Modal, Select, Table } from "antd";
import { SectionCard } from "../ui/SectionCard";
import { Money } from "../ui/Money";
import { formatDayShort } from "../lib/dates";
import {
  allLoanOrigins,
  allocateRepayment,
  linkPaybackPatch,
  loanOriginStatus,
  originKind,
  paybackLinks,
  personShare,
  unlinkedRest,
} from "../lib/lending";
import type { Person, Transaction } from "../types";

type PersonEdit = Partial<Pick<Person, "name" | "aliases" | "ibans" | "notes">>;

export interface PeopleActions {
  onAdd: (name: string) => Promise<Person>;
  onUpdate: (id: string, patch: PersonEdit) => Promise<void>;
  onDelete: (id: string, moveTo?: string) => Promise<void>;
  onPatch: (id: string, patch: Partial<Transaction>) => Promise<void>;
}

/** Bookings that name this person, on the booking or on one of its split parts. */
function bookingsOf(person: Person, transactions: Transaction[]): Transaction[] {
  return transactions.filter(
    (tx) => tx.loanPersonId === person.id || tx.splits.some((line) => line.personId === person.id),
  );
}

export function ManagePeople({
  people,
  transactions,
  actions,
}: {
  people: Person[];
  transactions: Transaction[];
  actions: PeopleActions;
}) {
  const [editing, setEditing] = useState<Person | null>(null);
  const [linking, setLinking] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const counts = useMemo(
    () => new Map(people.map((person) => [person.id, bookingsOf(person, transactions).length])),
    [people, transactions],
  );
  const list = people.filter((person) => person.role !== "self");

  return (
    <SectionCard
      title="Everyone"
      padded={false}
      extra={
        <Button size="small" type="primary" onClick={() => setAdding(true)}>
          Add person
        </Button>
      }
    >
      <Table<Person>
        size="middle"
        rowKey="id"
        dataSource={list}
        pagination={list.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
        columns={[
          { title: "Name", render: (_, person) => <span className="tx-payee">{person.name}</span> },
          {
            title: "Also shows up as",
            render: (_, person) => {
              const other = person.aliases.filter((alias) => alias !== person.name);
              return other.length ? other.join(", ") : <span className="tx-muted">—</span>;
            },
          },
          { title: "Bookings", align: "right", width: 100, render: (_, person) => counts.get(person.id) ?? 0 },
          {
            title: "",
            width: 200,
            align: "right",
            render: (_, person) => (
              <span className="people-actions">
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
          bookings={counts.get(editing.id) ?? 0}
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
                ? `${bookings} booking${bookings === 1 ? "" : "s"} name ${person.name}. Move them to:`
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
