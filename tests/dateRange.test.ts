import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRange, monthEnd, monthRange, wholeMonths } from "../src/lib/dates.ts";

test("month ends handle short months and leap years", () => {
  assert.equal(monthEnd("2026-02"), "2026-02-28");
  assert.equal(monthEnd("2028-02"), "2028-02-29");
  assert.equal(monthEnd("2026-12"), "2026-12-31");
});

test("a range of whole months is recognised, a cut one is not", () => {
  assert.deepEqual(wholeMonths({ from: "2026-09-01", to: "2026-12-31" }), { from: "2026-09", to: "2026-12" });
  assert.equal(wholeMonths({ from: "2026-09-03", to: "2026-12-31" }), null);
});

test("range labels read naturally", () => {
  assert.equal(formatRange(monthRange("2026-12")), "December 2026");
  assert.equal(formatRange({ from: "2026-09-01", to: "2026-12-31" }), "Sep – Dec 2026");
  assert.match(formatRange({ from: "2026-11-03", to: "2026-12-15" }), /^03 Nov – 15 Dec 2026$/);
});
