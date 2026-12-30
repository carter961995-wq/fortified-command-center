import { ContractorPicker } from "./contractor-picker";
import Link from "next/link";
import ContractorDocuments from "./contractor-documents";
import { notFound } from "next/navigation";
import { addInvoiceAdjustmentAction, addInvoiceLineItemAction, addJobCostAction, addMaintenanceVisitAction, addPaymentAction, addQuoteLineItemAction, advanceWorkOrderStatusAction, createRecordAction, createWorkOrderFromVisitAction, updateRecordAction } from "../lib/actions";
import { displayValue, formatDate, money, nextWorkOrderStatus, percent, type PlainRow } from "../lib/business";
import { fetchContractorDirectory, fetchInvoiceRelated, fetchMaintenanceVisits, fetchModulePage, fetchModuleRecord, fetchRelationOptions, fetchWorkOrderRelated, getSessionContext, moduleForSlug } from "../lib/data";
import { RelationPicker } from "./relation-picker";
import type { ModuleDefinition, ModuleField } from "../lib/schema";
import { workOrderLifecycle } from "../lib/schema";
import { DataTable } from "./data-table";
import { Badge, ButtonLink, Card, EmptyState, ErrorNotice, KeyValue, PageHeader, SecondaryButton, SubmitButton } from "./ui";
import { WorkOrderFiles } from "./work-order-files";

function fieldValue(record: PlainRow | null | undefined, field: ModuleField) {
  const value = record?.[field.name];
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value;
  return value === null || value === undefined ? "" : String(value);
}

function FormField({ field, value, options }: { field: ModuleField; value?: unknown; options?: { value: string; label: string; trades?: string[] }[] }) {
  const inputName = field.name;
  const defaultValue = value === true || value === false ? undefined : String(value ?? "");
  if (field.type === "textarea" || field.type === "array") {
    return (
      <label className="md:col-span-2">
        {field.label}
        <textarea name={inputName} defaultValue={defaultValue} placeholder={field.placeholder} required={field.required} />
        {field.help ? <span className="text-xs font-medium text-stone-500">{field.help}</span> : null}
      </label>
    );
  }
  if (field.type === "select") {
    return (
      <label>
        {field.label}
        <select name={inputName} defaultValue={defaultValue || String(field.options?.[0] ?? "")} required={field.required}>
          {field.options?.map((option) => <option value={option} key={option}>{option}</option>)}
        </select>
      </label>
    );
  }
  if (field.type === "relation" && field.relation) {
    if (field.relation.table === "subcontractors") {
      return <ContractorPicker name={inputName} label={field.label} options={options ?? []} defaultValue={defaultValue} required={field.required} />;
    }
    return (
      <RelationPicker
        name={inputName}
        label={field.label}
        table={field.relation.table}
        labelKey={field.relation.label}
        required={field.required}
        defaultValue={defaultValue}
        initialOptions={options ?? []}
      />
    );
  }
  if (field.type === "checkbox") {
    return (
      <label className="flex min-h-12 flex-row items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
        <input className="h-4 w-4" name={inputName} type="checkbox" defaultChecked={Boolean(value)} />
        <span>{field.label}</span>
      </label>
    );
  }
  const coordinateLimit = field.name === "service_latitude" ? 90 : field.name === "service_longitude" ? 180 : undefined;
  const type = field.type === "money" || field.type === "number" ? "number" : field.type;
  return (
    <label>
      {field.label}
      <input name={inputName} type={type} min={coordinateLimit && -coordinateLimit} max={coordinateLimit}
        step={coordinateLimit ? "0.000001" : type === "number" ? "0.01" : undefined} defaultValue={defaultValue} placeholder={field.placeholder} required={field.required} />
    </label>
  );
}

async function RecordForm({ def, record, id }: { def: ModuleDefinition; record?: PlainRow | null; id?: string }) {
  const relationOptions = await fetchRelationOptions(def.fields);
  const action = id ? updateRecordAction.bind(null, def.slug, id) : createRecordAction.bind(null, def.slug);
  return (
    <Card>
      <form action={action} className="grid gap-4 md:grid-cols-2">
        {def.fields.map((field) => <FormField field={field} key={field.name} value={fieldValue(record, field)} options={relationOptions[field.name]} />)}
        <div className="flex gap-3 md:col-span-2">
          <SubmitButton>{id ? `Save ${def.singular}` : `Create ${def.singular}`}</SubmitButton>
          <Link className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-black" href={`/${def.slug}`}>Cancel</Link>
        </div>
      </form>
    </Card>
  );
}

export async function ModuleListPage({ slug, page = 1, q = "", status = "", trade = "" }: { slug: string; page?: number; q?: string; status?: string; trade?: string }) {
  const def = moduleForSlug(slug);
  if (!def) notFound();
  const directory = slug === "subcontractors"
    ? await fetchContractorDirectory({ page, q, status, trade })
    : null;
  const result = directory ?? await fetchModulePage(def, { page, q, status });
  const selectedTrade = directory?.trade ?? "";
  const statusField = def.fields.find((field) => field.name === def.statusField && field.type === "select");
  const empty = result.total === 0 && !q && !status && !selectedTrade;
  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader title={def.label} description={def.description} action={<ButtonLink href={`/${def.slug}/new`}>New {def.singular}</ButtonLink>} />
      {slug === "subcontractors" && <div className="flex gap-4"><Link className="font-bold underline" href={selectedTrade ? `/subcontractor-map?trade=${encodeURIComponent(selectedTrade)}` : "/subcontractor-map"}>Subcontractor Map</Link><Link className="font-bold underline" href="/company-documents">Fortified company documents</Link></div>}
      <ErrorNotice message={result.error} />
      {empty ? <EmptyState title={`No ${def.label.toLowerCase()} yet`} description={`Create the first ${def.singular.toLowerCase()} to start tracking this part of the business.`} action={<ButtonLink href={`/${def.slug}/new`}>New {def.singular}</ButtonLink>} /> : (
        <DataTable
          rows={result.rows}
          columns={def.listColumns}
          basePath={`/${def.slug}`}
          primaryKey={def.primaryField}
          slug={def.slug}
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          q={q}
          status={status}
          trade={selectedTrade}
          trades={directory?.trades}
          statuses={statusField?.options ?? []}
        />
      )}
    </div>
  );
}

export async function ModuleNewPage({ slug, workOrderId }: { slug: string; workOrderId?: string }) {
  const def = moduleForSlug(slug);
  if (!def) notFound();
  let prefill: PlainRow | undefined;
  if (workOrderId && ["quotes","invoices"].includes(slug)) {
    const { supabase } = await getSessionContext();
    if (!supabase) return <ErrorNotice message="Sign in before preparing the linked draft." />;
    const { data: job, error } = await supabase.from("work_orders").select("id,customer_id,location_id,status,scope_summary").eq("id",workOrderId).maybeSingle();
    if (error || !job || !job.customer_id || !job.location_id || job.status === "Cancelled") return <ErrorNotice message="Verify the selected work order, customer and location first." />;
    const { data: linked, error: linkedError } = await supabase.from(def.table).select("id,status").eq("work_order_id",workOrderId);
    if (linkedError) return <ErrorNotice message="Could not verify existing billing records. Open the work order before continuing." />;
    const existing = (linked ?? []).find(row => slug === "invoices" ? row.status !== "void" : ["draft","sent","approved"].includes(row.status));
    if (existing) return <Card><p>A linked {def.singular.toLowerCase()} already exists. Review it rather than creating another.</p><ButtonLink href={`/${slug}/${existing.id}`}>Open existing record</ButtonLink></Card>;
    if (slug === "invoices" && job.status !== "Ready to Invoice") return <ErrorNotice message="Verify completion and mark the job Ready to Invoice before preparing a new draft." />;
    prefill = { work_order_id:job.id, customer_id:job.customer_id, location_id:job.location_id, status:"draft" };
  }
  return (
    <div className="grid gap-6">
      <PageHeader title={`New ${def.singular}`} description={def.description} />
      {prefill && <Card><p>Linked draft: verify the scope, price, prior customer records and applicable terms. No price is inferred from a DNE/NTE and nothing is sent automatically.</p></Card>}
      <RecordForm def={def} record={prefill} />
    </div>
  );
}

function DetailGrid({ def, record }: { def: ModuleDefinition; record: PlainRow }) {
  return (
    <Card>
      <h2 className="mb-4 text-lg font-black">Record details</h2>
      <dl className="grid gap-3 md:grid-cols-3">
        {def.fields.map((field) => {
          const value = field.type === "money" ? money(record[field.name]) : field.type === "date" ? formatDate(record[field.name]) : field.type === "checkbox" ? (record[field.name] ? "Yes" : "No") : displayValue(record, field.name);
          return <KeyValue key={field.name} label={field.label} value={value} />;
        })}
      </dl>
    </Card>
  );
}

function WorkOrderPipeline({ record }: { record: PlainRow }) {
  const next = nextWorkOrderStatus(record.status);
  const action = next ? advanceWorkOrderStatusAction.bind(null, String(record.id), next) : null;
  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-lg font-black">Status pipeline</h2>
          <p className="mt-1 text-sm text-stone-600">Required lifecycle timestamps are set automatically when statuses advance.</p>
        </div>
        {action ? <form action={action}><SecondaryButton>Advance to {next}</SecondaryButton></form> : null}
      </div>
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
        {workOrderLifecycle.map((status) => {
          const active = status === record.status;
          return <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-black ${active ? "border-amber-700 bg-amber-700 text-white" : "border-stone-200 bg-stone-50 text-stone-500"}`} key={status}>{status}</span>;
        })}
      </div>
    </Card>
  );
}

function MiniTable({ title, rows, columns }: { title: string; rows: PlainRow[]; columns: { key: string; label: string; type?: "money" | "date" | "status" }[] }) {
  return (
    <Card>
      <h2 className="mb-4 text-lg font-black">{title}</h2>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-stone-500"><tr>{columns.map((col) => <th className="border-b border-stone-200 px-3 py-2" key={col.key}>{col.label}</th>)}</tr></thead>
            <tbody>
              {rows.map((row) => <tr key={String(row.id)}>{columns.map((col) => <td className="border-b border-stone-100 px-3 py-2" key={col.key}>{col.type === "money" ? money(row[col.key]) : col.type === "date" ? formatDate(row[col.key]) : col.type === "status" ? <Badge>{displayValue(row, col.key)}</Badge> : displayValue(row, col.key)}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-stone-500">No records yet.</p>}
    </Card>
  );
}

async function WorkOrderRelated({ record }: { record: PlainRow }) {
  const related = await fetchWorkOrderRelated(String(record.id));
  const subOptions = await fetchRelationOptions([{ name: "subcontractor_id", label: "Subcontractor", type: "relation", relation: { table: "subcontractors", value: "id", label: "company_name" } }]);
  return (
    <div className="grid gap-6">
      <Card>
        <h2 className="text-lg font-black">Profit snapshot</h2>
        <dl className="mt-4 grid gap-3 md:grid-cols-4">
          <KeyValue label="Invoice revenue" value={money(related.profit.revenue)} />
          <KeyValue label="Job costs" value={money(related.profit.totalCosts)} />
          <KeyValue label="Gross profit" value={money(related.profit.grossProfit)} />
          <KeyValue label="Gross margin" value={percent(related.profit.grossMargin)} />
        </dl>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <MiniTable title="Quotes" rows={related.quotes} columns={[{ key: "quote_number", label: "Quote #" }, { key: "status", label: "Status", type: "status" }, { key: "total_amount", label: "Total", type: "money" }]} />
        <MiniTable title="Invoices" rows={related.invoices} columns={[{ key: "invoice_number", label: "Invoice #" }, { key: "status", label: "Status", type: "status" }, { key: "balance_due", label: "Balance", type: "money" }]} />
      </div>
      <Card>
        <h2 className="mb-4 text-lg font-black">Add job cost</h2>
        <form action={addJobCostAction.bind(null, String(record.id))} className="grid items-start gap-3 md:grid-cols-4">
          <select name="cost_type"><option>subcontractor</option><option>materials</option><option>equipment</option><option>travel</option><option>permit</option><option>other</option></select>
          <ContractorPicker compact name="subcontractor_id" label="Cost subcontractor" options={subOptions.subcontractor_id ?? []} />
          <input name="description" placeholder="Description" required />
          <input name="amount" placeholder="Amount" step="0.01" type="number" required />
          <input name="receipt_url" placeholder="Receipt URL" />
          <label className="flex flex-row items-center gap-2"><input className="h-4 w-4" name="paid" type="checkbox" /> Paid</label>
          <input name="paid_at" type="date" />
          <SubmitButton>Add cost</SubmitButton>
        </form>
      </Card>
      <MiniTable title="Job costs" rows={related.jobCosts} columns={[{ key: "cost_type", label: "Type" }, { key: "description", label: "Description" }, { key: "amount", label: "Amount", type: "money" }]} />
      <WorkOrderFiles workOrderId={String(record.id)} photos={related.photos} documents={related.documents} />
    </div>
  );
}

async function InvoiceRelated({ record }: { record: PlainRow }) {
  const related = await fetchInvoiceRelated(String(record.id));
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black">Invoice PDF</h2>
          <Link className="font-black text-amber-700" href={`/api/invoices/${String(record.id)}/pdf`} target="_blank">Open PDF</Link>
        </div>
        <p className="mt-2 text-sm text-stone-600">Server-generated branded PDF with Fortified header, invoice details, job location, line items, terms, and footer.</p>
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-black">Add invoice line item</h2>
        <form action={addInvoiceLineItemAction.bind(null, String(record.id))} className="grid gap-3">
          <input name="description" placeholder="Description" required />
          <div className="grid gap-3 md:grid-cols-3"><input name="quantity" placeholder="Qty" type="number" step="0.01" defaultValue="1" /><input name="unit_price" placeholder="Unit price" type="number" step="0.01" /><SubmitButton>Add item</SubmitButton></div>
        </form>
      </Card>
      <MiniTable title="Line items" rows={related.lineItems} columns={[{ key: "description", label: "Description" }, { key: "quantity", label: "Qty" }, { key: "unit_price", label: "Unit", type: "money" }, { key: "total", label: "Total", type: "money" }]} />
      <Card>
        <h2 className="mb-4 text-lg font-black">Record payment</h2>
        <form action={addPaymentAction.bind(null, String(record.id), String(record.customer_id))} className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2"><input name="amount" placeholder="Amount" min="0.01" step="0.01" inputMode="decimal" type="number" required /><input name="payment_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></div>
          <div className="grid gap-3 md:grid-cols-2"><select name="payment_method"><option>cash</option><option>check</option><option>ach</option><option>card</option><option>wire</option><option>other</option></select><input name="reference_number" placeholder="Reference #" /></div>
          <textarea name="notes" placeholder="Payment notes" />
          <p className="text-xs text-stone-500">Payments must be greater than zero, with at most two decimal places. Refunds use the adjustment form.</p>
          <SubmitButton>Record payment</SubmitButton>
        </form>
        <form action={addInvoiceAdjustmentAction.bind(null, String(record.id), String(record.customer_id))} className="mt-6 grid gap-3 border-t border-stone-200 pt-4">
          <h3 className="text-sm font-black">Record adjustment</h3>
          <div className="grid gap-3 md:grid-cols-2"><input name="amount" placeholder="Signed amount, for example -25.00" step="0.01" inputMode="decimal" required /><input name="reason" placeholder="Reason for the refund or adjustment" required /></div>
          <SubmitButton>Save adjustment</SubmitButton>
        </form>
      </Card>
      <MiniTable title="Payments" rows={related.payments} columns={[{ key: "payment_date", label: "Date", type: "date" }, { key: "payment_method", label: "Method" }, { key: "amount", label: "Amount", type: "money" }, { key: "reference_number", label: "Reference" }]} />
    </div>
  );
}

async function QuoteRelated({ record }: { record: PlainRow }) {
  const { supabase } = await getSessionContext();
  const { data } = supabase ? await supabase.from("quote_line_items").select("*").eq("quote_id", String(record.id)).order("created_at", { ascending: true }) : { data: [] };
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <h2 className="mb-4 text-lg font-black">Add quote line item</h2>
        <form action={addQuoteLineItemAction.bind(null, String(record.id))} className="grid gap-3">
          <input name="description" placeholder="Description" required />
          <div className="grid gap-3 md:grid-cols-3"><input name="quantity" placeholder="Qty" type="number" step="0.01" defaultValue="1" /><input name="unit_price" placeholder="Unit price" type="number" step="0.01" /><SubmitButton>Add item</SubmitButton></div>
        </form>
      </Card>
      <MiniTable title="Quote line items" rows={(data ?? []) as PlainRow[]} columns={[{ key: "description", label: "Description" }, { key: "quantity", label: "Qty" }, { key: "unit_price", label: "Unit", type: "money" }, { key: "total", label: "Total", type: "money" }]} />
    </div>
  );
}

async function MaintenanceRelated({ record }: { record: PlainRow }) {
  const visits = await fetchMaintenanceVisits(String(record.id));
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <h2 className="mb-4 text-lg font-black">Schedule maintenance visit</h2>
        <form action={addMaintenanceVisitAction.bind(null, String(record.id))} className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2"><input name="scheduled_date" type="date" required /><select name="status"><option>scheduled</option><option>completed</option><option>missed</option><option>cancelled</option></select></div>
          <input name="completed_date" type="date" />
          <textarea name="notes" placeholder="Visit notes" />
          <SubmitButton>Add visit</SubmitButton>
        </form>
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-black">Maintenance visits</h2>
        {visits.length ? <div className="grid gap-3">{visits.map((visit) => <div className="rounded-xl border border-stone-200 p-3" key={String(visit.id)}><div className="flex items-center justify-between gap-3"><Badge>{displayValue(visit, "status")}</Badge><span className="text-sm font-bold">{formatDate(visit.scheduled_date)}</span></div><p className="mt-2 text-sm text-stone-600">{displayValue(visit, "notes")}</p>{!visit.work_order_id ? <form action={createWorkOrderFromVisitAction.bind(null, String(visit.id), String(record.id))} className="mt-3"><SecondaryButton>Create linked work order</SecondaryButton></form> : <Link className="mt-3 inline-block text-sm font-black text-amber-700" href={`/work-orders/${String(visit.work_order_id)}`}>Open linked work order</Link>}</div>)}</div> : <p className="text-sm text-stone-500">No visits scheduled.</p>}
      </Card>
    </div>
  );
}

export async function ModuleDetailPage({ slug, id }: { slug: string; id: string }) {
  const def = moduleForSlug(slug);
  if (!def) notFound();
  const { data: record, error } = await fetchModuleRecord(def, id);
  if (!record && !error) notFound();
  return (
    <div className="grid gap-6">
      <PageHeader title={record ? displayValue(record, def.primaryField) : def.singular} description={def.description} action={<ButtonLink href={`/${def.slug}/new`}>New {def.singular}</ButtonLink>} />
      <ErrorNotice message={error} />
      {record ? (
        <>
          {def.slug === "work-orders" ? <WorkOrderPipeline record={record} /> : null}
          {slug === "subcontractors" ? <>
            <details className="rounded-lg border p-4"><summary className="cursor-pointer font-bold">Contact, coverage and rates</summary><DetailGrid def={def} record={record} /></details>
            <ContractorDocuments owner={id} name={String(record.company_name)} />
            <details className="rounded-lg border p-4"><summary className="cursor-pointer font-bold">Edit subcontractor information</summary><RecordForm def={def} record={record} id={id} /></details>
          </> : <>
          <DetailGrid def={def} record={record} />
          <div>
            <h2 className="mb-4 text-xl font-black">Edit {def.singular}</h2>
            <RecordForm def={def} record={record} id={id} />
          </div>
          </>}
          {def.slug === "work-orders" ? <WorkOrderRelated record={record} /> : null}
          {def.slug === "invoices" ? <InvoiceRelated record={record} /> : null}
          {def.slug === "quotes" ? <QuoteRelated record={record} /> : null}
          {def.slug === "maintenance-contracts" ? <MaintenanceRelated record={record} /> : null}
        </>
      ) : null}
    </div>
  );
}
