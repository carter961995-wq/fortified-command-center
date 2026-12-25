import { z } from "zod";
import { entrySchema, norm, validateRegister } from "./operations.ts";
import { workOrderStatuses } from "./schema.ts";

const str = z.string().max(12000);
const id = z.string().uuid();
const date = z.iso.date();
const amount = z.number().finite().min(0).max(1e12);
const base = z.object({ id, created_at: date.optional() });
const customer = base
  .extend({ company_name: str.min(1), customer_type: str, status: str })
  .strict();
const location = base
  .extend({
    customer_id: id,
    location_name: str.min(1),
    address: str.optional(),
    city: str.optional(),
    state: str.optional(),
  })
  .strict();
const sub = base
  .extend({
    company_name: str.min(1),
    owner_name: str.optional(),
    city: str.optional(),
    state: str.optional(),
    trades: z.array(str).optional(),
    phone: str.optional(),
    email: str.optional(),
    notes: str.optional(),
    status: z.enum(["inactive", "probation", "blocked", "active"]).optional(),
    w9_received: z.boolean().optional(),
    insurance_expiration: date.optional(),
  })
  .strict();
const job = base
  .extend({
    customer_id: id,
    location_id: id,
    work_order_number: str.min(1),
    customer_work_order_number: str.optional(),
    title: str.min(1),
    source: str,
    status: z.enum(workOrderStatuses),
    scope_summary: str.optional(),
    internal_notes: str.optional(),
    priority: str,
    not_to_exceed_amount: amount.optional(),
  })
  .strict();
const invoice = base
  .extend({
    customer_id: id,
    work_order_id: id.optional(),
    location_id: id.optional(),
    invoice_number: str.min(1),
    total_amount: amount,
    balance_due: amount,
    amount_paid: amount,
    opening_applied: amount,
    invoice_date: date,
    due_date: date.optional(),
    status: z.enum([
      "sent",
      "paid",
      "overdue",
      "partially_paid",
      "void",
      "draft",
    ]),
    notes: str.optional(),
  })
  .strict()
  .refine(
    (r) =>
      r.opening_applied === r.amount_paid &&
      Math.round(100 * r.total_amount) ===
        Math.round(100 * r.balance_due) + Math.round(100 * r.amount_paid),
    "Invoice balances disagree.",
  );
const invoiceLine = base
  .extend({
    invoice_id: id,
    description: str,
    total: z.number().finite(),
    quantity: z.number().finite().nullable(),
    unit_price: z.number().finite().nullable(),
  })
  .strict();
const quote = base
  .extend({
    quote_number: str.min(1),
    customer_id: id,
    work_order_id: id,
    location_id: id,
    status: z.enum(["draft", "sent", "approved", "rejected", "expired"]),
    total_amount: amount,
    internal_notes: str.optional(),
  })
  .strict();
export const packSchema = z
  .object({
    format: z.literal("fortified-operations-v1"),
    entries: z.array(entrySchema).max(40000),
    tables: z
      .object({
        customers: z.array(customer),
        locations: z.array(location),
        subcontractors: z.array(sub),
        work_orders: z.array(job),
        invoices: z.array(invoice),
        quotes: z.array(quote),
        invoice_line_items: z.array(invoiceLine).optional(),
      })
      .strict(),
  })
  .strict();
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const relations: Record<string, string> = {
  customer_id: "customers",
  location_id: "locations",
  work_order_id: "work_orders",
  invoice_id: "invoices",
};
function matchKey(table: string, r: Row) {
  switch (table) {
    case "customers":
    case "subcontractors":
      return norm(r.company_name);
    case "invoice_line_items":
      return String(r.id);
    case "locations":
      return [r.customer_id, r.location_name, r.address, r.state]
        .map(norm)
        .join("|");
    case "work_orders":
      return [
        r.customer_id,
        r.customer_work_order_number || r.work_order_number,
      ]
        .map(norm)
        .join("|");
    default:
      return [r.customer_id, r.invoice_number || r.quote_number]
        .map(norm)
        .join("|");
  }
}
/** Merge into a copy. Existing records and locally edited fields take precedence. */
export function mergePack(snapshot: Tables, raw: unknown) {
  const pack = packSchema.parse(raw);
  validateRegister(pack.entries);
  const tables = structuredClone(snapshot);
  const remap = new Map<string, string>();
  const skippedInvoices = new Set<string>();
  let added = 0;
  let enriched = false;
  for (const [table, incoming] of Object.entries(pack.tables)) {
    const rows = (tables[table] ??= []);
    for (const source of incoming ?? []) {
      const row: Row = { ...source };
      if (
        table === "invoice_line_items" &&
        skippedInvoices.has(String(row.invoice_id))
      )
        continue;
      for (const [field, target] of Object.entries(relations)) {
        if (!row[field]) continue;
        row[field] = remap.get(target + ":" + row[field]) ?? row[field];
        if (!tables[target]?.some((r) => r.id === row[field]))
          throw Error("Missing linked " + target + " record.");
      }
      const byId = rows.find((r) => r.id === row.id);
      const matches = rows.filter(
        (r) => matchKey(table, r) === matchKey(table, row),
      );
      if (matches.length > 1 || (byId && matches.length && byId !== matches[0]))
        throw Error(
          "Ambiguous " + table + " record. Resolve duplicates and retry.",
        );
      const existing = byId ?? matches[0];
      if (table === "invoices" && existing)
        skippedInvoices.add(String(source.id));
      remap.set(table + ":" + source.id, String(existing?.id ?? row.id));
      if (existing && table === "subcontractors") {
        // Add newly documented base locations to existing profiles without changing edited contact or routing data.
        if (!existing.city && !existing.state && row.city && row.state) {
          existing.city = row.city;
          existing.state = row.state;
          enriched = true;
        }
        if ((!Array.isArray(existing.trades) || !existing.trades.length) && Array.isArray(row.trades) && row.trades.length) {
          existing.trades = row.trades;
          enriched = true;
        }
      }
      if (!existing) {
        rows.push(row);
        added++;
      }
    }
  }
  return { tables, added, remap, enriched };
}
