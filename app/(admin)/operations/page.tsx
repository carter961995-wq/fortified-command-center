import { getSessionContext } from "../../../lib/data";
import { isLiveLocalMode } from "../../../lib/env";
import { businessToday } from "../../../lib/business";
import { readRegister } from "../../../lib/operations-store";
import Operations from "../../../components/operations";
import { loadJobIntakeStore } from "../../../lib/integrations/job-intake";
export const dynamic = "force-dynamic";

async function loadRows(
  db: NonNullable<Awaited<ReturnType<typeof getSessionContext>>["supabase"]>,
  table: string,
  columns: string,
) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .order("id")
      .range(offset, offset + 499);
    if (error) throw Error("Could not read " + table + ": " + error.message);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
export default async function OperationsPage() {
  const { supabase } = await getSessionContext();
  if (!supabase)
    return <p>Open the desktop workspace or sign in to your Command Center.</p>;
  try {
    const [register, intake] = await Promise.all([readRegister(), loadJobIntakeStore()]);
    const [
      jobs,
      invoices,
      quotes,
      subs,
      customers,
      locations,
      photos,
      payments,
    ] = await Promise.all([
      loadRows(
        supabase,
        "work_orders",
        "id,customer_id,location_id,subcontractor_id,work_order_number,customer_work_order_number,title,status,source,scheduled_date,completed_date,requested_date,due_date,scope_summary,trade_type,priority,not_to_exceed_amount",
      ),
      loadRows(
        supabase,
        "invoices",
        "id,invoice_number,invoice_date,total_amount,balance_due,amount_paid,due_date,status,customer_id,work_order_id",
      ),
      loadRows(
        supabase,
        "quotes",
        "id,quote_number,total_amount,valid_until,status,customer_id,work_order_id",
      ),
      loadRows(
        supabase,
        "subcontractors",
        "id,company_name,w9_received,coi_received,insurance_expiration,subcontractor_agreement_signed,status",
      ),
      loadRows(supabase, "customers", "id,company_name"),
      loadRows(supabase, "locations", "id,state,city"),
      loadRows(supabase, "work_order_photos", "id,work_order_id,photo_type"),
      loadRows(supabase, "payments", "id,amount,payment_date,notes"),
    ]);
    const client = new Map(
      customers.map((r) => [r.id, String(r.company_name)]),
    );
    const loc = new Map(locations.map((r) => [r.id, r]));
    const crew = new Map(subs.map((r) => [r.id, String(r.company_name)]));
    const after = new Set(
      photos
        .filter((r) => r.photo_type === "after")
        .map((r) => r.work_order_id),
    );
    const issued = new Set(
      invoices
        .filter((r) => r.status !== "draft" && r.status !== "void")
        .map((r) => r.work_order_id),
    );
    const pick = (r: Record<string, unknown>, k: string) => String(r[k] ?? "");
    const jobRows = jobs.map((r) => ({
      id: pick(r, "id"),
      order: String(r.customer_work_order_number || r.work_order_number || ""),
      title: pick(r, "title"),
      client: client.get(r.customer_id) ?? "Unspecified",
      state: String(loc.get(r.location_id)?.state || ""),
      crew: crew.get(r.subcontractor_id) ?? "",
      source: pick(r, "source"),
      status: pick(r, "status"),
      date: pick(r, "scheduled_date"),
      due: pick(r, "due_date"),
      requested: pick(r, "requested_date"),
      scope: pick(r, "scope_summary"),
      priority: pick(r, "priority"),
      trade: pick(r, "trade_type"),
      limit:
        r.not_to_exceed_amount == null ? null : Number(r.not_to_exceed_amount),
      completed: !!r.completed_date,
      after: after.has(r.id),
      issued: issued.has(r.id),
    }));
    const financial = (rows: typeof invoices, key: string) =>
      rows.map((r) => ({
        id: pick(r, "id"),
        number: pick(r, key),
        client: client.get(r.customer_id) ?? "Unspecified",
        jobId: pick(r, "work_order_id"),
        status: pick(r, "status"),
        total: Number(r.total_amount ?? 0),
        balance: Number(r.balance_due ?? 0),
        paid: r.amount_paid == null ? null : Number(r.amount_paid),
        due: pick(r, key === "invoice_number" ? "due_date" : "valid_until"),
      }));
    const today = businessToday();
    const receipts =
      payments
        .filter(
          (p) =>
            String(p.payment_date || "").slice(0, 4) === today.slice(0, 4) &&
            String(p.payment_date) <= today &&
            !String(p.notes || "").startsWith("Adjustment:"),
        )
        .reduce((n, p) => n + Math.round(Number(p.amount) * 100), 0) / 100;
    return (
      <Operations
        register={register}
        intake={intake.records.map(r => ({id:r.id, status:r.status, category:r.category, dispatchHold:r.dispatchHold, receivedAt:r.receivedAt, subject:r.subject,
          parsed:{workOrderNumber:r.parsed.workOrderNumber, city:r.parsed.city, state:r.parsed.state, description:r.parsed.description, dueDate:r.parsed.dueDate, priority:r.parsed.priority, tradeType:r.parsed.tradeType},
          workOrderId:r.workOrderId, dispatch:r.dispatch ? {status:r.dispatch.status, contractorName:r.dispatch.contractorName, updatedAt:r.dispatch.updatedAt, sentAt:r.dispatch.sentAt}:null}))}
        today={today}
        local={isLiveLocalMode()}
        jobs={jobRows}
        invoices={financial(invoices, "invoice_number")}
        quotes={financial(quotes, "quote_number")}
        receipts={receipts}
        subs={subs.map((r) => ({
          id: pick(r, "id"),
          name: pick(r, "company_name"),
          status: pick(r, "status"),
          w9: !!r.w9_received,
          coi: !!r.coi_received,
          expiration: pick(r, "insurance_expiration"),
          agreement: !!r.subcontractor_agreement_signed,
        }))}
      />
    );
  } catch (e) {
    return (
      <section role="alert">
        <h1>National Operations</h1>
        <p>{e instanceof Error ? e.message : "Operations could not load."}</p>
      </section>
    );
  }
}
