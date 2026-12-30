import type { JobIntakeRecord } from "./integrations/job-intake.ts";
import { norm, closeoutFlags, type Entry } from "./operations.ts";

export type DeskJob = { id: string; order: string; title: string; client: string; state: string; crew: string; status: string; date: string; due: string; requested: string; trade: string; priority: string; completed: boolean; after: boolean; issued: boolean };
export type DeskFinancial = { id: string; number: string; client: string; jobId: string; status: string; total: number; balance: number; due: string };
export type DeskIntake = Pick<JobIntakeRecord, "id" | "status" | "category" | "dispatchHold" | "receivedAt" | "subject" | "parsed" | "workOrderId"> & { dispatch?: Pick<NonNullable<JobIntakeRecord["dispatch"]>, "status" | "contractorName" | "updatedAt" | "sentAt"> | null };
export type DeskAction = { id: string; lane: "Dispatch" | "Quotes" | "Follow-ups" | "Closeout" | "Invoices"; label: string; subject: string; detail: string; href: string; priority: number; date: string; draft?: string; secondary?: { label: string; href: string } };
const url = (path: string, id: string) => path + encodeURIComponent(id);
const age = (date: string | null | undefined, today: string) => date && /^\d{4}-\d{2}-\d{2}/.test(date) ? (Date.parse(today) - Date.parse(date.slice(0, 10))) / 86400000 : -1;
const ref = (s: string) => s ? " regarding " + s : "";
export function dailyDesk(intake: DeskIntake[], jobs: DeskJob[], quotes: DeskFinancial[], invoices: DeskFinancial[], entries: Entry[], today: string): DeskAction[] {
  const items: DeskAction[] = [];
  const add = (item: DeskAction) => items.push(item);
  const knownJobs = new Set(jobs.map(j => j.id));
  const liveQuotes = quotes.filter(q => ["draft", "sent", "approved"].includes(q.status));
  const liveInvoices = invoices.filter(i => i.status !== "void");
  for (const r of intake) {
    if (r.status === "dismissed" || r.dispatch?.status === "withdrawn") continue;
    const subject = [r.parsed.workOrderNumber && "WO " + r.parsed.workOrderNumber, r.parsed.city, r.parsed.state, r.parsed.description || r.subject].filter(Boolean).join(" · ").slice(0, 240) || "Unidentified intake";
    const base = { id: "intake:" + r.id, subject, href: url("/job-intake?id=", r.id), date: r.parsed.dueDate || r.receivedAt.slice(0,10), priority: /emergency|urgent/i.test(r.parsed.priority || "") ? 100 : 60 };
    const linked = r.workOrderId && knownJobs.has(r.workOrderId);
    if (r.dispatchHold || r.dispatch?.status === "send_uncertain") {
      add({ ...base, priority: 100, lane: "Dispatch", label: "Resolve dispatch hold", detail: r.dispatchHold || "Delivery uncertain. Verify before sending again." });
    } else if (r.dispatch?.status === "pending_review") {
      add({ ...base, lane: "Dispatch", label: "Review crew dispatch", detail: (r.dispatch.contractorName || "Proposed crew") + " · verify customer permission, scope and separate crew limit." });
    } else if (r.dispatch?.status === "needs_contractor") {
      add({ ...base, lane: "Dispatch", label: "Find a qualified contractor", detail: "No accepted crew. Check coverage, rates, credentials and response time.", secondary: {label:"Search coverage map",href:"/subcontractor-map?trade=" + encodeURIComponent(r.parsed.tradeType || "")} });
    } else if (!linked && r.category === "invitation_to_bid") {
      add({ ...base, lane: "Quotes", label: "Review RFQ and build estimate", detail: "Verify quantities, deadline and pricing; create a tracked job first." });
    } else if (!linked && r.category === "approved_quote") {
      add({ ...base, lane: "Dispatch", label: "Verify approval and schedule", detail: "Check written customer approval and crew availability." });
    } else if (!linked && r.category === "work_order" && !r.dispatch) {
      add({ ...base, lane: "Dispatch", label: "Review work order", detail: "Verify the WO, scope and customer cap; select a qualified crew." });
    } else if (!linked && r.category === "quoted" && age(r.receivedAt, today) >= 3) {
      add({ ...base, priority: 40, lane: "Follow-ups", label: "Check quote status", detail: "Mailbox classification only; verify the latest customer reply before following up." });
    }
  }
  for (const j of jobs) {
    if (j.status === "Cancelled") continue;
    const subject = [j.order && "WO " + j.order, j.state, j.title].filter(Boolean).join(" · ");
    const base = {id:"job:" + j.id, subject, href:url("/work-orders/", j.id), date:j.due || j.date || j.requested, priority: /emergency|urgent/i.test(j.priority) || (j.due && j.due < today) ? 95 : 65};
    const notes = j.order ? entries.filter(r => r.kind === "closeout" && norm(r.scope) === norm(j.client) && norm(r.order) === norm(j.order)) : [];
    const hasInvoice = liveInvoices.some(i => i.jobId === j.id);
    const hasQuote = liveQuotes.some(q => q.jobId === j.id);
    const flags = closeoutFlags(j.status, j.completed, j.after, j.issued || hasInvoice, notes);
    if (flags.length) {
      add({...base, id:base.id+":closeout", priority:85, lane:"Closeout",label:"Verify completion and billing",detail:flags.join(" · ") + ". Check provider records before billing.",
        draft: !j.after ? "Hi, please send the completion photos, arrival/departure times and site sign-off" + ref(j.order ? "work order " + j.order : j.title) + ". Thank you." : undefined,
        secondary: !hasInvoice && j.after && !notes.some(n=>["No charge","Invoice submitted","Billing review"].includes(n.status)) && j.status === "Ready to Invoice" ? {label:"Prepare linked invoice draft",href:url("/invoices/new?workOrder=",j.id)} : undefined});
    } else if (j.status === "Ready to Invoice" && !hasInvoice && !notes.some(n=>["No charge","Invoice submitted","Billing review"].includes(n.status))) {
      add({...base, priority:85, lane:"Invoices",label:"Prepare linked invoice draft",detail:"Verify completed scope, approved price, photos, signoff and existing external invoices.",href:url("/invoices/new?workOrder=",j.id)});
    }
    if (["Closed","Paid","Invoiced","Completed by Sub","Ready to Invoice"].includes(j.status) || j.completed) continue;
    if (["Quote Needed","Needs Site Info","Waiting on Sub Quote"].includes(j.status) && !hasQuote) {
      add({...base,lane:"Quotes",label:j.status === "Quote Needed" ? "Prepare estimate draft" : j.status,detail:"Confirm measurements, inclusions, costs and margin before customer submission.",
        secondary:{label:"Prepare linked quote draft",href:url("/quotes/new?workOrder=",j.id)},
        draft:j.status === "Waiting on Sub Quote" ? "Hi, could you send your itemized pricing and earliest availability" + ref(j.order ? "work order " + j.order : j.title) + "? Please confirm scope and what is included. Thank you." : undefined});
    } else if (["New","Approved","Scheduled","In Progress","Callback/Warranty","Needs Review"].includes(j.status) && !intake.some(r => r.workOrderId === j.id && ["pending_review","needs_contractor","send_uncertain"].includes(r.dispatch?.status || ""))) {
      add({...base,lane:j.crew ? "Follow-ups":"Dispatch",label:j.crew ? "Confirm field status":"Confirm crew and next step",detail:j.status + (j.crew ? " · " + j.crew : " · no assigned crew in tracker"),
        draft:j.crew ? "Hi, could you confirm the current status, ETA and any outstanding requirements" + ref(j.order ? "work order " + j.order : j.title) + "? Thank you." : undefined,
        secondary:!j.crew ? {label:"Search coverage map",href:"/subcontractor-map?trade=" + encodeURIComponent(j.trade || "")} : undefined});
    }
  }
  for (const q of liveQuotes) {
    if (q.status === "approved") continue;
    add({id:"quote:"+q.id,lane:q.status === "draft" ? "Quotes":"Follow-ups",label:q.status === "draft" ? "Review existing quote draft":"Check customer quote decision",
      subject:q.number + " · " + q.client,detail:q.status === "draft" ? "Existing draft; do not create another." : "Verify the latest reply before contacting the customer.",
      date:q.due, priority:q.due && q.due <= today ? 80:45,href:url("/quotes/",q.id),
      draft:q.status === "sent" ? "Hi, just checking whether you have an update on our quote " + q.number + ". Please let us know if you need anything else from us. Thank you." : undefined});
  }
  for (const i of liveInvoices) {
    if (i.status === "draft") add({id:"invoice:"+i.id,lane:"Invoices",label:"Review existing invoice draft",subject:i.number+" · "+i.client,detail:"Draft only; verify line items, amount and approval before submission.",date:i.due,priority:80,href:url("/invoices/",i.id)});
    else if (["sent","partially_paid","overdue"].includes(i.status) && i.balance > 0 && i.due && i.due < today) add({id:"invoice:"+i.id,lane:"Follow-ups",label:"Reconcile overdue invoice",subject:i.number+" · "+i.client,detail:"Tracker balance only; verify remittance and bank receipt before sending a reminder.",date:i.due,priority:70,href:url("/invoices/",i.id),draft:"Hi, could you confirm payment or remittance status for invoice " + i.number + "? Thank you."});
  }
  return items.sort((a,b)=>b.priority-a.priority || (a.date || "9999").localeCompare(b.date || "9999") || a.id.localeCompare(b.id));
}
