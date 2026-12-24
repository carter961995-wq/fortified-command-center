import test from "node:test";
import assert from "node:assert/strict";
import {
  closeoutFlags,
  documentState,
  validateRegister,
  workflow,
  entrySchema,
  type Entry,
} from "../lib/operations.ts";
import { mergePack } from "../lib/operations-import.ts";
const entry = (changes: Partial<Entry>): Entry => ({
  id: "r1",
  kind: "deposit",
  label: "B1",
  scope: "Customer A",
  date: "2026-01-01",
  status: "Bank cleared",
  amount: "120.50",
  note: "",
  source: "bank statement",
  order: "",
  parent: "",
  ...changes,
});
test("split deposits use cents, client and stable references", () => {
  const deposit = entry({}),
    first = entry({
      id: "a1",
      kind: "allocation",
      parent: "r1",
      status: "Document matched",
      amount: "100",
    }),
    second = { ...first, id: "a2", amount: "20.50" };
  assert.doesNotThrow(() => validateRegister([deposit, first, second]));
  assert.throws(
    () => validateRegister([deposit, first, { ...second, amount: "20.51" }]),
    /exceed/,
  );
  assert.throws(
    () => validateRegister([deposit, { ...first, scope: "Other" }]),
    /client/,
  );
  assert.throws(
    () => validateRegister([deposit, { ...deposit, id: "r2" }]),
    /reference/,
  );
  assert.equal(
    entrySchema.safeParse({ ...deposit, amount: "1.009" }).success,
    false,
  );
});
test("closeout handles callbacks, deposits, missing images and submitted evidence", () => {
  assert.deepEqual(
    closeoutFlags("Closed", true, false, false, [
      entry({ status: "No charge" }),
    ]),
    ["Verify completion photos"],
  );
  assert.deepEqual(
    closeoutFlags("Closed", true, true, true, [
      entry({ status: "Partial billing" }),
    ]),
    ["Verify final billing"],
  );
  assert.deepEqual(
    closeoutFlags("Closed", true, true, false, [
      entry({ status: "Invoice submitted" }),
    ]),
    [],
  );
  assert.deepEqual(closeoutFlags("Approved", false, false, false, []), []);
});
test("client instructions and expirations", () => {
  assert.match(workflow("Divisions Maintenance Group"), /Control Center/);
  assert.match(workflow("All Green Management"), /mHelpDesk/);
  assert.match(workflow("TrueSource"), /Affiliate Connect/);
  assert.equal(
    documentState(entry({ date: "2026-01-03" }), "2026-01-02"),
    "Due in 1 days",
  );
  assert.equal(
    documentState(entry({ date: "2026-01-01" }), "2026-01-02"),
    "Expired",
  );
});
test("private import reuses existing clients, preserves edits and never partially merges", () => {
  const cid = crypto.randomUUID(),
    localId = crypto.randomUUID(),
    loc = crypto.randomUUID();
  const snapshot = {
    customers: [{ id: localId, company_name: "CUSTOMER A", notes: "keep" }],
  };
  const pack = {
    format: "fortified-operations-v1",
    entries: [],
    tables: {
      customers: [
        {
          id: cid,
          company_name: "Customer A",
          customer_type: "commercial",
          status: "active",
        },
      ],
      locations: [{ id: loc, customer_id: cid, location_name: "Store 10" }],
      subcontractors: [],
      work_orders: [],
      quotes: [],
      invoices: [],
    },
  };
  const result = mergePack(snapshot, pack);
  assert.equal(result.added, 1);
  assert.equal(result.tables.locations[0].customer_id, localId);
  assert.equal(mergePack(result.tables, pack).added, 0);
  assert.equal(result.tables.customers[0].notes, "keep");
  assert.throws(
    () =>
      mergePack(snapshot, {
        ...pack,
        tables: { ...pack.tables, customers: [] },
      }),
    /Missing linked/,
  );
  assert.deepEqual(Object.keys(snapshot), ["customers"]);
});
