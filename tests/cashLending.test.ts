import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const ADMIN_KEY = randomBytes(12).toString("base64url");
const dataDir = mkdtempSync(join(tmpdir(), "haushalt-cash-"));
let server: ChildProcess;
let base = "";
const cookies = new Map<string, string>();

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const eq = pair.indexOf("=");
    cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any };
}

before(async () => {
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
  base = `http://127.0.0.1:${port}/api/v1`;
  server = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    env: { ...process.env, HAUSHALT_DATA_DIR: dataDir, PORT: String(port), ADMIN_KEY, HOST: "127.0.0.1" },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${base}/device`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  assert.equal((await call("POST", "/device/pair", { adminKey: ADMIN_KEY })).status, 200);
  const profile = await call("POST", "/profiles", { name: "Cash test", pin: "2580" });
  assert.equal(profile.status, 200);
  assert.equal((await call("POST", `/profiles/${profile.data.id}/unlock`, { pin: "2580" })).status, 200);
});

after(async () => {
  server.kill();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(dataDir, { recursive: true, force: true });
});

test("cash lent to a person is owed back, and cash paid back settles their oldest loans", async () => {
  const alex = (await call("POST", "/people", { name: "Alex Example" })).data;
  await call("POST", "/cash/movements", { type: "opening", amount: 500, date: "2026-01-01" });

  const missing = await call("POST", "/cash/movements", { type: "out", amount: 50, date: "2026-01-05", categoryId: "loan_out" });
  assert.equal(missing.status, 400, "a person is required");

  for (const [amount, date] of [
    [100, "2026-01-05"],
    [50, "2026-02-05"],
  ] as const) {
    const res = await call("POST", "/cash/movements", {
      type: "out",
      amount,
      date,
      categoryId: "loan_out",
      loanPersonId: alex.id,
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
  }

  let lending = (await call("GET", "/lending")).data;
  const row = () => (lending as any[]).find((r) => r.person.id === alex.id);
  assert.deepEqual([row().lent, row().outstanding], [150, 150]);

  const back = await call("POST", "/cash/movements", {
    type: "in",
    amount: 120,
    date: "2026-03-01",
    categoryId: "loan_in",
    loanPersonId: alex.id,
  });
  assert.equal(back.status, 201);

  lending = (await call("GET", "/lending")).data;
  assert.deepEqual([row().repaid, row().outstanding], [120, 30]);
  const txs = (await call("GET", "/transactions")).data as any[];
  const payback = txs.find((t) => t.amount === 120);
  assert.deepEqual(
    payback.loanLinks.map((l: any) => l.amount),
    [100, 20],
    "oldest loan first",
  );
  assert.equal((await call("GET", "/cash")).data.balance, 500 - 150 + 120);
});

test("splitting part of a loan off as shopping lowers what is owed", async () => {
  const sam = (await call("POST", "/people", { name: "Sam Example" })).data;
  const res = await call("POST", "/cash/movements", {
    type: "out",
    amount: 300,
    date: "2026-04-01",
    categoryId: "loan_out",
    loanPersonId: sam.id,
  });
  assert.equal(res.status, 201);
  const loan = ((await call("GET", "/transactions")).data as any[]).find((t) => t.id === res.data.movement.transactionId);
  const patched = await call("PATCH", `/transactions/${loan.id}`, {
    splits: [
      { id: "a", categoryId: "shopping", amount: 65 },
      { id: "b", categoryId: "loan_out", amount: 235, personId: sam.id },
    ],
    categoryId: null,
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.data));
  const row = ((await call("GET", "/lending")).data as any[]).find((r) => r.person.id === sam.id);
  assert.equal(row.lent, 235);
});

test("people can be renamed, given other names, and deleted with their bookings moved", async () => {
  const a = (await call("POST", "/people", { name: "Robin Example" })).data;
  const b = (await call("POST", "/people", { name: "Kim Example" })).data;
  const edited = await call("PATCH", `/people/${a.id}`, { name: "Robin E.", aliases: ["Robin E.", "Revolut Robin"], ibans: ["de00 0000 0000 0000 0000 00"] });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.name, "Robin E.");
  assert.deepEqual(edited.data.ibans, ["DE00000000000000000000"]);
  assert.equal((await call("PATCH", `/people/${a.id}`, { name: " " })).status, 400);

  const res = await call("POST", "/cash/movements", { type: "out", amount: 40, date: "2026-04-03", categoryId: "loan_out", loanPersonId: a.id });
  assert.equal(res.status, 201);
  const removed = await call("DELETE", `/people/${a.id}`, { moveTo: b.id });
  assert.equal(removed.status, 200);
  assert.ok(!(removed.data.people as any[]).some((p) => p.id === a.id));
  const moved = ((await call("GET", "/transactions")).data as any[]).find((t) => t.id === res.data.movement.transactionId);
  assert.equal(moved.loanPersonId, b.id);
  assert.equal((await call("DELETE", `/people/${a.id}`)).status, 404);
});
