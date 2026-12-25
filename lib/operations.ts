import { z } from "zod";
import { isCalendarDate } from "./business.ts";

export const kinds = [
  "document",
  "rate",
  "review",
  "deposit",
  "allocation",
  "closeout",
  "snapshot",
] as const;
export type Kind = (typeof kinds)[number];
export const statuses: Record<Kind, string[]> = {
  document: [
    "Unverified",
    "Requested",
    "Received",
    "Verified",
    "Exempt",
    "Expired",
  ],
  rate: [
    "Standard",
    "Job exception",
    "Historical benchmark",
    "Proposed",
    "Superseded",
  ],
  review: ["Open", "Awaiting approval", "Approved", "Completed", "Superseded"],
  deposit: ["Bank match pending", "Bank cleared"],
  allocation: ["Advice only", "Document matched", "Ledger verified"],
  closeout: [
    "Invoice submitted",
    "Partial billing",
    "Billing review",
    "No charge",
    "Photos verified",
  ],
  snapshot: ["YTD revenue", "Accounts receivable", "YTD collections"],
};
const text = z.string().trim().max(12000);
const short = z.string().trim().max(300);
const date = z
  .string()
  .refine((s) => !s || isCalendarDate(s), "Use a valid calendar date.");
export const entrySchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,110}$/),
    kind: z.enum(kinds),
    label: short.min(1),
    scope: short,
    date,
    status: short,
    amount: z
      .string()
      .regex(/^(?:\d{1,12}(?:\.\d{1,2})?)?$/, "Use dollars and cents."),
    note: text,
    source: text,
    fileUrl: z
      .string()
      .max(3000)
      .refine(
        (s) =>
          !s ||
          /^\/api\/contractor-files\/[0-9a-f-]{36}$/i.test(s) ||
          (() => {
            try {
              const u = new URL(s);
              return u.protocol === "https:" && !u.username && !u.password;
            } catch {
              return false;
            }
          })(),
        "Enter an HTTPS document link.",
      )
      .optional(),
    parent: short,
    order: short,
  })
  .strict()
  .superRefine((r, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!statuses[r.kind].includes(r.status)) fail("Choose a valid status.");
    if (
      ["deposit", "allocation", "rate", "snapshot"].includes(r.kind) &&
      !r.amount
    )
      fail("Enter an amount.");
    if (["deposit", "allocation"].includes(r.kind) && !Number(r.amount))
      fail("Enter a positive amount.");
    if (
      ["allocation", "deposit", "closeout", "document"].includes(r.kind) &&
      !r.scope
    )
      fail("Enter the client or contractor.");
    if (r.kind === "closeout" && !r.order)
      fail("Enter the customer work order number.");
    if (r.kind === "rate" && r.status === "Job exception" && !r.order)
      fail("Identify the job for this exception.");
    if (r.kind === "allocation" && !r.parent) fail("Select the deposit.");
    if (["snapshot", "review", "deposit"].includes(r.kind) && !r.date)
      fail("Enter a date.");
    if (
      (r.kind === "snapshot" ||
        r.status === "Bank cleared" ||
        r.status === "Ledger verified" ||
        r.status === "Photos verified") &&
      !r.source
    )
      fail("Add the supporting report or evidence.");
  });
export type Entry = z.infer<typeof entrySchema>;
export const cents = (d: string | number) => Math.round(Number(d) * 100);
export const norm = (s: unknown) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
export function validateRegister(rows: Entry[]) {
  const ids = new Set<string>();
  const deposits = new Map<string, Entry>();
  const references = new Set<string>();
  const sums = new Map<string, number>();
  for (const row of rows) {
    if (ids.has(row.id)) throw Error("Duplicate record ID.");
    ids.add(row.id);
    if (row.kind !== "deposit") continue;
    const key = norm(row.scope) + "|" + norm(row.label);
    if (references.has(key))
      throw Error("This client already has a deposit with that reference.");
    references.add(key);
    deposits.set(row.id, row);
  }
  for (const row of rows.filter((r) => r.kind === "allocation")) {
    const deposit = deposits.get(row.parent);
    if (!deposit || norm(row.scope) !== norm(deposit.scope))
      throw Error("The allocation and deposit must belong to the same client.");
    sums.set(row.parent, (sums.get(row.parent) ?? 0) + cents(row.amount));
  }
  for (const [id, total] of sums)
    if (total > cents(deposits.get(id)!.amount))
      throw Error("Allocated amounts exceed the deposit.");
}
export function documentState(r: Entry, today: string) {
  if (r.status === "Exempt")
    return r.date && r.date < today ? "Expired" : r.status;
  if (!r.date) return r.status;
  const days = (Date.parse(r.date) - Date.parse(today)) / 86400000;
  if (days < 0) return "Expired";
  return days <= 30 ? "Due in " + days + " days" : r.status;
}
export function workflow(client: string, source = "") {
  const key = norm(client + " " + source);
  if (/all green management|\bagm\b/.test(key))
    return "AGM · Use mHelpDesk. Check in on arrival and out on each departure through Fortified dispatch. Collect before, during and after photos and store sign-off. Verify the performed scope and authorized billing amount.";
  if (/divisions maintenance|\bdmg\b/.test(key))
    return "DMG · Confirm written subcontracting consent. Use the technician app for each JOB and visit. Verify check-in, check-out, required photos and sign-off. Office reviews the visit and submits through Control Center.";
  if (/truesource|true source/.test(key))
    return "TrueSource · Use the assigned Affiliate Connect work order. Verify its arrival, closeout and billing requirements before submission.";
  return "Use this client’s work order for arrival, approvals, closeout evidence and billing.";
}
export function closeoutFlags(
  status: string,
  completed: unknown,
  after: boolean,
  issued: boolean,
  notes: Entry[],
) {
  if (
    status === "Cancelled" ||
    (!completed &&
      ![
        "Completed by Sub",
        "Ready to Invoice",
        "Invoiced",
        "Paid",
        "Closed",
      ].includes(status))
  )
    return [];
  const flags: string[] = [];
  if (!after && !notes.some((r) => r.status === "Photos verified"))
    flags.push("Verify completion photos");
  if (notes.some((r) => r.status === "Billing review"))
    flags.push("Resolve billing exception");
  else if (
    !notes.some(
      (r) => r.status === "Invoice submitted" || r.status === "No charge",
    ) &&
    (!issued || notes.some((r) => r.status === "Partial billing"))
  )
    flags.push(issued ? "Verify final billing" : "Verify invoice submission");
  return flags;
}
export const registerSchema = z.object({
  revision: z.number().int().nonnegative(),
  entries: z.array(entrySchema).max(40000),
});
export type Register = z.infer<typeof registerSchema>;

export const COMPANY_DOCUMENT_OWNER = "fortified-company";
export function documentsForOwner(
  entries: Entry[],
  owner: string,
  name: string,
) {
  return entries
    .filter(
      (r) =>
        r.kind === "document" &&
        (r.parent
          ? r.parent === owner
          : owner !== COMPANY_DOCUMENT_OWNER && norm(r.scope) === norm(name)),
    )
    .sort(
      (a, b) =>
        Number(/w[ -]?9/i.test(b.label)) - Number(/w[ -]?9/i.test(a.label)) ||
        a.label.localeCompare(b.label),
    );
}

/** Fill missing source files on older imports without replacing locally edited fields. */
export function mergeDocumentLinks(existing: Entry[], incoming: Entry[]) {
  const byId = new Map(incoming.map((r) => [r.id, r]));
  const currentIds = new Set(existing.map((r) => r.id));
  return existing
    .map((old) => {
      const fresh = byId.get(old.id);
      if (
        old.kind !== "document" ||
        fresh?.kind !== "document" ||
        norm(old.scope) !== norm(fresh.scope) ||
        (old.parent && fresh.parent && old.parent !== fresh.parent)
      )
        return old;
      return {
        ...old,
        parent: old.parent || fresh.parent,
        fileUrl: old.fileUrl || fresh.fileUrl,
      };
    })
    .concat(incoming.filter((r) => !currentIds.has(r.id)));
}
