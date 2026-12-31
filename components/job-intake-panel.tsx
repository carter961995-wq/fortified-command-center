"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Send,
  StickyNote,
} from "lucide-react";
import type { ContractorCopy } from "../lib/integrations/job-intake";
import type { JobAiReview } from "../lib/integrations/job-ai-review";

type ParsedJobFields = {
  customerName?: string;
  storeNumber?: string;
  locationName?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  workOrderNumber?: string;
  portalJobId?: string;
  purchaseOrderNumber?: string;
  description?: string;
  jobDetails?: string;
  dneAmount?: number | null;
  timeframe?: string;
  dueDate?: string | null;
  requestedDate?: string | null;
  priority?: string;
  tradeType?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
};

type JobIntakeRecord = {
  id: string;
  status: "new" | "reviewed" | "tracked" | "dismissed";
  source: "gmail" | "mhelpdesk" | "truesource" | "manual";
  sourceRef: string;
  dispatchHold?: string;
  receivedAt: string;
  updatedAt: string;
  subject?: string;
  from?: string;
  snippet?: string;
  rawText: string;
  parsed: ParsedJobFields;
  category?:
    | "invitation_to_bid"
    | "quoted"
    | "approved_quote"
    | "work_order"
    | "invoice"
    | "other";
  notes: string;
  scheduledDate?: string | null;
  photoUrls: string[];
  files?: Array<{ name: string; mimeType?: string; sourceUrl?: string; localPath?: string }>;
  dispatch?: {
    status: "pending_review" | "assigned" | "sent" | "needs_contractor" | "withdrawn" | "send_uncertain";
    contractorName?: string;
    contractorEmail?: string;
    reason?: string;
    fortifiedWorkOrderNumber?: string;
    documentPath?: string;
    contractorCopy?: ContractorCopy;
    sentAt?: string;
    error?: string;
  } | null;
  workOrderId?: string | null;
  emailDraft?: {
    to: string;
    cc?: string;
    subject: string;
    body: string;
    status: "draft" | "approved" | "sent";
    updatedAt: string;
    reviewedAt?: string;
    sentAt?: string;
  } | null;
  mhelpdeskPush?: {
    status: "ready" | "pushed" | "failed" | "needs_connection";
    fieldMap: Record<string, unknown>;
    error?: string;
    updatedAt: string;
  } | null;
};

function money(value?: number | null) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-lg bg-[#0c172b] px-3 py-2">
      <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-100">{value?.trim() || "—"}</p>
    </div>
  );
}

const PIPELINE = [
  { id: "all", label: "All" },
  { id: "invitation_to_bid", label: "Invitation to bid" },
  { id: "quoted", label: "Quoted" },
  { id: "approved_quote", label: "Approved quotes" },
  { id: "work_order", label: "Work orders" },
] as const;

function recordCategory(record: JobIntakeRecord) {
  return record.category || "work_order";
}

function projectLabel(record: JobIntakeRecord) {
  return (
    [
      record.parsed.customerName,
      record.parsed.storeNumber ? `Store ${record.parsed.storeNumber}` : null,
      record.parsed.locationName,
    ]
      .filter(Boolean)
      .join(" · ") || "Unassigned project"
  );
}

export function JobIntakePanel({ initialId }: { initialId?: string }) {
  const [records, setRecords] = useState<JobIntakeRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialId);
  const [message, setMessage] = useState("");
  const [manualText, setManualText] = useState("");
  const [query, setQuery] = useState("");
  const [pipeline, setPipeline] = useState<(typeof PIPELINE)[number]["id"]>("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | JobIntakeRecord["source"]>("all");
  const [groupProjects, setGroupProjects] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [aiReview, setAiReview] = useState<JobAiReview | null>(null);
  const [reviewPending, setReviewPending] = useState(false);

  const selected = useMemo(
    () => selectedId ? records.find((record) => record.id === selectedId) ?? null : records[0] ?? null,
    [records, selectedId]
  );

  const currentReview = aiReview?.recordId === selected?.id && aiReview?.updatedAt === selected?.updatedAt ? aiReview : null;

  const crewWorkflow = Boolean(selected?.dispatch || selected?.dispatchHold || ["work_order", "approved_quote"].includes(selected?.category ?? ""));

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return records.filter((record) => {
      if (pipeline !== "all" && recordCategory(record) !== pipeline) return false;
      if (sourceFilter !== "all" && record.source !== sourceFilter) return false;
      if (!needle) return true;
      const haystack = [
        record.subject,
        record.from,
        record.snippet,
        record.rawText,
        record.source,
        recordCategory(record),
        projectLabel(record),
        ...Object.values(record.parsed).map((value) => (value == null ? "" : String(value))),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [records, query, pipeline, sourceFilter]);

  const grouped = useMemo(() => {
    if (!groupProjects) return [{ project: "Jobs", jobs: visible }];
    const map = new Map<string, JobIntakeRecord[]>();
    for (const record of visible) {
      const key = projectLabel(record);
      const list = map.get(key) ?? [];
      list.push(record);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([project, jobs]) => ({ project, jobs }));
  }, [visible, groupProjects]);

  async function refresh() {
    const response = await fetch("/api/integrations/job-intake");
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "Failed to load job intake.");
      return;
    }
    setRecords(body.records ?? []);
    if (!selectedId && body.records?.[0]?.id) setSelectedId(body.records[0].id);
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      await fetch("/api/integrations/dispatch-monitor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "tick" }),
      }).catch(() => null);
      if (!cancelled) await refresh();
    }
    boot();
    const timer = setInterval(() => {
      fetch("/api/integrations/dispatch-monitor")
        .then(() => (cancelled ? null : refresh()))
        .catch(() => null);
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function patchSelected(payload: Record<string, unknown>, successMessage?: string) {
    if (!selected) return;
    startTransition(async () => {
      setMessage("");
      const response = await fetch(`/api/integrations/job-intake/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        setMessage(body.error || "Update failed.");
        return;
      }
      setRecords((current) => current.map((record) => (record.id === body.record.id ? body.record : record)));
      if (successMessage) setMessage(successMessage);
    });
  }

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const id = selected.id, updatedAt = selected.updatedAt;
    fetch("/api/integrations/job-intake/ai-review", { method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({id, expectedUpdatedAt:updatedAt, live:false}), signal:controller.signal })
      .then(r=>r.ok?r.json():null).then(body=>{if(body?.review && !controller.signal.aborted) setAiReview(prev => prev?.recordId === id && prev.updatedAt === updatedAt && prev.mode === "openai" ? prev : body.review);}).catch(()=>{});
    return ()=>controller.abort();
  }, [selected?.id, selected?.updatedAt]);

  async function runAiReview(live: boolean) {
    if (!selected || reviewPending) return;
    setReviewPending(true);
    setMessage("");
    setAiReview(null);
    try {
      const response = await fetch("/api/integrations/job-intake/ai-review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: selected.id, expectedUpdatedAt: selected.updatedAt, live }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Review failed.");
      setAiReview(body.review);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Review unavailable.");
    } finally {
      setReviewPending(false);
    }
  }

  function importManual() {
    startTransition(async () => {
      setMessage("");
      const response = await fetch("/api/integrations/job-intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subject: "Manual job import",
          rawText: manualText,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setMessage(body.error || "Import failed.");
        return;
      }
      setManualText("");
      setSelectedId(body.record.id);
      await refresh();
      setMessage("Job parsed and added to the intake list.");
    });
  }

  function syncGmail() {
    startTransition(async () => {
      setMessage("");
      const response = await fetch("/api/integrations/sync-all", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const body = await response.json();
      if (!response.ok) {
        setMessage(body.error || "Sync failed. Connect Gmail or a portal on Job Sources first.");
        return;
      }
      await refresh();
      const summary = body.summary;
      setMessage(
        summary?.message ||
          `Sync complete. ${summary?.jobs?.imported ?? 0} new jobs, ${summary?.inbox?.total ?? 0} mailbox items organized.`
      );
    });
  }

  function sendEmail() {
    if (!selected?.emailDraft) return;
    startTransition(async () => {
      setMessage("");
      const response = await fetch(`/api/integrations/job-intake/${selected.id}/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const body = await response.json();
      if (!response.ok) {
        setMessage(body.error || "Send failed.");
        return;
      }
      setRecords((current) => current.map((record) => (record.id === body.record.id ? body.record : record)));
      setMessage(
        body.record?.dispatch?.status === "sent"
          ? "Reviewed dispatch sent with the approved crew-only scope and limit."
          : body.record?.emailDraft?.status === "sent"
            ? "Reviewed email sent."
            : "Dispatch saved after review. The contractor email is still waiting on a deliverable address."
      );
    });
  }

  return (
    <div className="mx-auto grid max-w-7xl gap-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.22em] text-orange-400">Automation</p>
          <h1 className="mt-1 text-3xl font-black uppercase tracking-tight text-white">Job Intake</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold text-slate-400">
            mHelpDesk, Affiliate Connect, and Gmail stay under watch. New assignments are prepared and held for review.
            Review the configured crew, enter a lower subcontractor limit, and choose what to share. Nothing sends automatically.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-lg border border-[#2b4168] px-4 py-2 text-sm font-black text-slate-200"
            disabled={isPending}
            onClick={() => refresh()}
            type="button"
          >
            <RefreshCw className="mr-2 inline size-4" />
            Refresh
          </button>
          <button
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-black text-white hover:bg-orange-600"
            disabled={isPending}
            onClick={syncGmail}
            type="button"
          >
            <Mail className="mr-2 inline size-4" />
            Pull current jobs
          </button>
          <Link className="rounded-lg border border-[#2b4168] px-4 py-2 text-sm font-black text-slate-200" href="/job-sources">
            Connect accounts
          </Link>
        </div>
      </header>

      {message ? (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm font-semibold text-orange-100">
          {message}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {PIPELINE.map((item) => (
          <button
            key={item.id}
            className={`rounded-full border px-3 py-1 text-xs font-black uppercase ${
              pipeline === item.id
                ? "border-orange-400 bg-orange-500/20 text-orange-200"
                : "border-[#2b4168] text-slate-300"
            }`}
            onClick={() => setPipeline(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
        <select
          className="rounded-full border border-[#2b4168] bg-[#0c172b] px-3 py-1 text-xs font-black uppercase text-slate-200"
          onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)}
          value={sourceFilter}
        >
          <option value="all">All sources</option>
          <option value="mhelpdesk">mHelpDesk</option>
          <option value="truesource">Affiliate Connect</option>
          <option value="gmail">Gmail</option>
          <option value="manual">Manual</option>
        </select>
        <button
          className={`rounded-full border px-3 py-1 text-xs font-black uppercase ${
            groupProjects ? "border-orange-400 bg-orange-500/20 text-orange-200" : "border-[#2b4168] text-slate-300"
          }`}
          onClick={() => setGroupProjects((value) => !value)}
          type="button"
        >
          <FolderKanban className="mr-1 inline size-3" />
          Group by project
        </button>
      </div>

      <label className="relative block">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
        <input
          className="w-full rounded-lg border border-[#223758] bg-[#0c172b] py-2 pl-10 pr-3 text-sm text-white outline-none focus:border-orange-500"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search work orders, stores, customers, projects…"
          value={query}
        />
      </label>

      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
        <aside className="overflow-hidden rounded-xl border border-[#1f304d] bg-[#111f38]">
          <div className="border-b border-[#1f304d] p-4">
            <h2 className="font-black text-white">Current work orders</h2>
            <p className="mt-1 text-xs text-slate-500">
              {visible.length} of {records.length} jobs
            </p>
          </div>
          <div className="max-h-[720px] overflow-y-auto">
            {grouped.map((group) => (
              <div key={group.project}>
                {groupProjects ? (
                  <p className="sticky top-0 border-b border-[#1f304d] bg-[#15243f] px-4 py-2 text-[10px] font-black uppercase tracking-wide text-orange-300">
                    {group.project}
                  </p>
                ) : null}
                {group.jobs.map((record) => {
                  const active = selected?.id === record.id;
                  return (
                    <button
                      className={`block w-full border-b border-[#1f304d] p-4 text-left ${
                        active ? "bg-orange-500/10" : "hover:bg-[#172844]"
                      }`}
                      key={record.id}
                      onClick={() => setSelectedId(record.id)}
                      type="button"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-black text-white">
                          {record.parsed.workOrderNumber || record.parsed.storeNumber || "New job"}
                        </p>
                        <span className="flex flex-col items-end gap-1">
                          <span className="rounded-full border border-[#2b4168] px-2 py-0.5 text-[10px] font-black uppercase text-slate-300">
                            {recordCategory(record).replace(/_/g, " ")}
                          </span>
                          {record.dispatch?.status === "pending_review" ? (
                            <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-200">
                              Needs review
                            </span>
                          ) : null}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-semibold text-slate-400">
                        {record.parsed.description || record.subject || record.snippet}
                      </p>
                      <p className="mt-2 text-[11px] uppercase tracking-wide text-slate-500">
                        {record.source} · {new Date(record.receivedAt).toLocaleString()}
                      </p>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        <div className="grid gap-4">
          {selected ? (
            <>
              <section className="rounded-xl border border-[#1f304d] bg-[#111f38] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-orange-400">Clean job document</p>
                    <h2 className="mt-1 text-2xl font-black text-white">
                      {selected.parsed.description || selected.subject || "Job brief"}
                    </h2>
                    <p className="mt-1 text-sm text-slate-400">
                      {selected.from || selected.source} · received {new Date(selected.receivedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-black text-white"
                      disabled={isPending}
                      onClick={() => patchSelected({ action: "accept_to_tracker" }, "Added to job tracker.")}
                      type="button"
                    >
                      <ClipboardList className="mr-2 inline size-3.5" />
                      Add to tracker
                    </button>
                    <button
                      className="rounded-lg border border-[#2b4168] px-3 py-2 text-xs font-black text-slate-200"
                      disabled={isPending}
                      onClick={() => patchSelected({ status: "reviewed" }, "Marked reviewed.")}
                      type="button"
                    >
                      Mark reviewed
                    </button>
                  </div>
                </div>

                {selected.dispatch ? (
                  <div className="mt-4 rounded-lg border border-orange-400/30 bg-[#0c172b] p-4">
                    <p className="text-xs font-black uppercase tracking-wide text-orange-300">Fortified dispatch</p>
                    <p className="mt-1 text-lg font-black text-white">
                      {selected.dispatch.fortifiedWorkOrderNumber || "Waiting on a work order number"}
                    </p>
                    <p className="mt-1 text-sm text-slate-200">
                      {selected.dispatch.contractorName
                        ? `${
                            selected.dispatch.status === "sent"
                              ? "Sent to"
                              : selected.dispatch.status === "pending_review"
                                ? "Proposed for"
                                : "Assigned to"
                          } ${selected.dispatch.contractorName}`
                        : "No contractor matched this location yet."}
                      {selected.dispatch.contractorEmail ? ` · ${selected.dispatch.contractorEmail}` : ""}
                    </p>
                    {selected.dispatch.status === "pending_review" ? (
                      <p className="mt-2 text-sm font-semibold text-amber-100">
                        This package is waiting. Approve the draft, then send, to assign{" "}
                        {selected.dispatch.contractorName || "the contractor"} and email the Fortified work order.
                        Review the crew-facing copy and confirm customer permission before sending.
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm text-slate-400">{selected.dispatch.error || selected.dispatch.reason}</p>
                    {selected.dispatch.status === "send_uncertain" ? <p className="mt-2 text-sm text-amber-200">Delivery unconfirmed. Check Gmail Sent before any manual retry.</p> : null}
                    {selected.dispatch.documentPath ? (
                      <a
                        className="mt-3 inline-block text-sm font-black text-orange-300"
                        href={`/api/integrations/dispatch-files?intakeId=${selected.id}&document=1`}
                      >
                        Open branded work order
                      </a>
                    ) : null}
                  </div>
                ) : null}

                <section className="mt-5 rounded-xl border border-orange-400/40 bg-[#0c172b] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-wide text-orange-300">Fence Freddy</p>
                      <h3 className="mt-1 text-lg font-black text-white">Review work order before dispatch</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        Compare source evidence, check conflicting limits and duplicate work-order IDs, and see the proposed crew.
                        Local review is free. A live review shares cleaned job text with OpenAI using GPT-6.3 Astra. It can use paid credits. Freddy cannot dispatch or edit records.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button className="rounded-lg border border-[#2b4168] px-3 py-2 text-xs font-black text-slate-200 disabled:opacity-50"
                        disabled={reviewPending} onClick={() => runAiReview(false)} type="button">
                        {reviewPending ? "Reviewing…" : "Local review (free)"}
                      </button>
                      <button className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-black text-white disabled:opacity-50"
                        disabled={reviewPending || currentReview?.apiEnabled === false} onClick={() => runAiReview(true)} type="button">
                        Freddy review (paid)
                      </button>
                      <Link className="rounded-lg border border-orange-400/50 px-3 py-2 text-xs font-black text-orange-200" href={`/fence-freddy?job=${encodeURIComponent(selected.id)}`}>
                        Ask Fence Freddy
                      </Link>
                    </div>
                  </div>
                  {currentReview ? (
                    <div className="mt-4 grid gap-3">
                      <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-400">
                        <span className="rounded-full border border-orange-400/30 px-3 py-1 text-orange-200">
                          {currentReview.mode === "openai" ? "Freddy + local evidence" : "Local evidence only"}
                        </span>
                        <span className="rounded-full border border-[#2b4168] px-3 py-1">Read-only · no dispatch</span>
                      </div>
                      {currentReview.notice && <p className="text-xs text-amber-200">{currentReview.notice}</p>}
                      {!currentReview.apiEnabled && <p className="text-xs text-slate-400">
                        Live AI not enabled. Desktop: Fortified → AI Connection. Hosted: configure the server-only OpenAI key. Local review works without credits.
                      </p>}
                      <div className="rounded-lg border border-[#223758] bg-[#091225] p-3">
                        <p className="text-xs font-black uppercase text-amber-200">Review checklist</p>
                        {currentReview.flags.length ? <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-amber-100">
                          {currentReview.flags.map(flag => <li key={flag}>{flag}</li>)}
                        </ul> : <p className="mt-2 text-xs text-slate-300">No checklist flags found. Still confirm scope, rates and approval.</p>}
                        <p className="mt-2 text-xs text-slate-300">Proposed crew: {currentReview.proposedCrew || "None"}</p>
                        {currentReview.crewReason && <p className="text-xs text-slate-400">{currentReview.crewReason}</p>}
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-[#223758]">
                        <table className="w-full text-left text-xs text-slate-200">
                          <thead className="bg-[#15243f] text-[10px] uppercase text-slate-400">
                            <tr><th className="p-2">Field</th><th className="p-2">Recorded</th><th className="p-2">Source evidence</th><th className="p-2">Review</th></tr>
                          </thead>
                          <tbody>
                            {currentReview.rows.map(row => (
                              <tr key={row.field} className="border-t border-[#223758] align-top">
                                <td className="p-2 font-semibold">{row.field.replace(/([A-Z])/g, " $1")}</td>
                                <td className="p-2">{row.recorded ?? "—"}</td>
                                <td className="p-2">
                                  {row.candidates.length ? row.candidates.map(candidate => (
                                    <div className="mb-2 last:mb-0" key={candidate.field + candidate.value}>
                                      <span className="font-bold text-white">{candidate.value}</span>
                                      <p className="mt-0.5 whitespace-pre-wrap text-slate-400">“{candidate.evidence}”</p>
                                    </div>
                                  )) : <span className="text-slate-500">No exact evidence found</span>}
                                </td>
                                <td className={`p-2 font-bold ${row.status === "matches" ? "text-emerald-300" : "text-amber-200"}`}>{row.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-slate-400">Review the original source and use the existing tracker/dispatch controls. AI never overwrites the job, approves a cap, assigns a crew, creates an invoice or sends an email.</p>
                    </div>
                  ) : reviewPending ? <p className="mt-3 text-xs text-orange-200">Gathering review evidence…</p> : null}
                </section>

                {selected.dispatchHold ? <p className="mt-3 text-sm font-semibold text-amber-200">{selected.dispatchHold}</p> : null}
                <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <Field label="Work order #" value={selected.parsed.workOrderNumber} />
                  <Field label="Provider job ID" value={selected.parsed.portalJobId} />
                  <Field label="Store #" value={selected.parsed.storeNumber} />
                  <Field label="PO #" value={selected.parsed.purchaseOrderNumber} />
                  <Field label="Customer" value={selected.parsed.customerName} />
                  <Field label="Location" value={selected.parsed.locationName} />
                  <Field
                    label="Address"
                    value={[selected.parsed.address, selected.parsed.city, selected.parsed.state, selected.parsed.zip]
                      .filter(Boolean)
                      .join(", ")}
                  />
                  <Field label="Our DNE / NTE" value={money(selected.parsed.dneAmount)} />
                  <Field label="Subcontractor NTE" value={money(selected.dispatch?.contractorCopy?.subcontractorDne)} />
                  <Field label="Timeframe" value={selected.parsed.timeframe} />
                  <Field label="Priority" value={selected.parsed.priority} />
                  <Field label="Due date" value={selected.parsed.dueDate} />
                  <Field label="Contact" value={selected.parsed.contactName} />
                  <Field label="Phone" value={selected.parsed.contactPhone} />
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#223758] bg-[#0c172b] p-4">
                    <div className="mb-2 flex items-center gap-2 text-orange-300">
                      <MapPin className="size-4" />
                      <h3 className="text-sm font-black uppercase">Job details</h3>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">
                      {selected.parsed.jobDetails || selected.rawText.slice(0, 1200)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#223758] bg-[#0c172b] p-4">
                    <div className="mb-2 flex items-center gap-2 text-orange-300">
                      <StickyNote className="size-4" />
                      <h3 className="text-sm font-black uppercase">Your notes</h3>
                    </div>
                    <textarea
                      className="min-h-36 w-full rounded-lg border border-[#223758] bg-[#091225] p-3 text-sm text-slate-100 outline-none focus:border-orange-500"
                      defaultValue={selected.notes}
                      key={`${selected.id}-notes`}
                      onBlur={(event) => patchSelected({ notes: event.target.value }, "Notes saved.")}
                      placeholder="Site conditions, crew notes, parts needed..."
                    />
                    <label className="mt-3 flex items-center gap-2 text-xs font-bold text-slate-400">
                      <CalendarDays className="size-3.5" />
                      Scheduled date
                      <input
                        className="ml-auto rounded border border-[#223758] bg-[#091225] px-2 py-1 text-slate-100"
                        defaultValue={selected.scheduledDate ?? ""}
                        key={`${selected.id}-schedule`}
                        onBlur={(event) =>
                          patchSelected({ scheduledDate: event.target.value || null }, "Schedule saved.")
                        }
                        type="date"
                      />
                    </label>
                    {selected.files?.length ? (
                      <div className="mt-3 grid gap-1">
                        <p className="text-xs font-black uppercase text-slate-400">Photos and files</p>
                        {selected.files.map((file, index) => (
                          <a
                            className="text-sm font-semibold text-orange-200"
                            href={
                              file.localPath
                                ? `/api/integrations/dispatch-files?intakeId=${selected.id}&file=${index}`
                                : file.sourceUrl || "#"
                            }
                            key={`${file.name}-${index}`}
                          >
                            {file.name}
                          </a>
                        ))}
                      </div>
                    ) : null}
                    {selected.workOrderId ? (
                      <p className="mt-3 text-xs font-semibold text-emerald-300">
                        Tracker link:{" "}
                        {selected.workOrderId.startsWith("local-")
                          ? "Local tracker (demo / no Supabase WO insert)"
                          : selected.workOrderId}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>

              <section className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-[#1f304d] bg-[#111f38] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-black text-white">Review before send</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Draft status: {selected.emailDraft?.status || "none"}
                        {selected.emailDraft?.reviewedAt ? " · reviewed" : ""}
                        {crewWorkflow ? ` · Crew limit: ${money(selected.dispatch?.contractorCopy?.subcontractorDne)}` : ""}
                      </p>
                    </div>
                    {!crewWorkflow ? <button
                      className="rounded-lg border border-[#2b4168] px-3 py-2 text-xs font-black text-slate-200"
                      disabled={isPending}
                      onClick={() => patchSelected({ action: "refresh_email_draft" }, "Email draft refreshed.")}
                      type="button"
                    >
                      Rebuild draft
                    </button> : null}
                  </div>
                  {crewWorkflow ? (
                    <div className="mt-4 grid gap-3">
                      {selected.dispatch?.status === "pending_review" || selected.dispatch?.status === "assigned" ? (
                        <form key={selected.id} className="grid gap-2" onSubmit={(event) => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          const customerDne = String(data.get("verifiedCustomerDne") || "").trim();
                          patchSelected({ action: "prepare_dispatch", verifiedCustomerDne: customerDne ? Number(customerDne) : undefined, contractorCopy: {
                            subcontractorDne: Number(data.get("subcontractorDne")),
                            scope: String(data.get("scope") ?? ""),
                            site: String(data.get("site") ?? ""),
                            schedule: String(data.get("schedule") ?? ""),
                            customerCleared: data.has("customerCleared"),
                          } }, "Crew-facing draft saved. Review the exact copy below.");
                        }}>
                          <p className="text-xs text-slate-400">Only the fields you enter below go out. Source emails, files, customer cap and private notes stay internal.</p>
                          <label className="grid gap-1 text-xs text-slate-300">
                            Verified customer DNE (internal only)
                            <input required type="number" name="verifiedCustomerDne" min="0.01" step="0.01" defaultValue={selected.parsed.dneAmount ?? undefined}
                              className="rounded-lg bg-[#0c172b] p-2 text-sm text-white" />
                          </label>
                          <label className="grid gap-1 text-xs text-slate-300">
                            Subcontractor DNE
                            <input required type="number" name="subcontractorDne" min="0.01" step="0.01" defaultValue={selected.dispatch.contractorCopy?.subcontractorDne}
                              className="rounded-lg bg-[#0c172b] p-2 text-sm text-white" />
                          </label>
                          <label className="grid gap-1 text-xs text-slate-300">
                            Scope for the crew
                            <textarea required name="scope" maxLength={2500} defaultValue={selected.dispatch.contractorCopy?.scope}
                              className="min-h-24 rounded-lg bg-[#0c172b] p-2 text-sm text-white" />
                          </label>
                          <label className="grid gap-1 text-xs text-slate-300">
                            Site information to share (optional)
                            <input name="site" maxLength={500} defaultValue={selected.dispatch.contractorCopy?.site}
                              className="rounded-lg bg-[#0c172b] p-2 text-sm text-white" />
                          </label>
                          <label className="grid gap-1 text-xs text-slate-300">
                            Schedule to share (optional)
                            <input name="schedule" maxLength={250} defaultValue={selected.dispatch.contractorCopy?.schedule}
                              className="rounded-lg bg-[#0c172b] p-2 text-sm text-white" />
                          </label>
                          <label className="flex gap-2 pt-1 text-xs text-slate-300">
                            <input name="customerCleared" type="checkbox" defaultChecked={selected.dispatch.contractorCopy?.customerCleared} />
                            I verified the customer DNE and that the customer permits this subcontractor on this job.
                          </label>
                          <button type="submit" disabled={isPending || Boolean(selected.dispatchHold)}
                            className="w-fit rounded-lg border border-[#2b4168] px-3 py-2 text-xs font-black text-slate-200">
                            Build crew-facing draft
                          </button>
                        </form>
                      ) : <p className="text-xs text-slate-400">A matching configured route and current assignment are required before preparing a dispatch.</p>}
                      {selected.dispatch?.contractorCopy && selected.emailDraft?.body ? (
                        <pre className="whitespace-pre-wrap rounded-lg bg-[#0c172b] p-3 text-xs leading-5 text-slate-100">{`To: ${selected.emailDraft.to}\nSubject: ${selected.emailDraft.subject}\n\n${selected.emailDraft.body}`}</pre>
                      ) : null}
                    </div>
                  ) : <div className="mt-4 grid gap-2">
                    <input
                      className="rounded-lg border border-[#223758] bg-[#0c172b] px-3 py-2 text-sm text-white"
                      defaultValue={selected.emailDraft?.to || ""}
                      key={`${selected.id}-to`}
                      onBlur={(event) =>
                        patchSelected({
                          emailDraft: { ...(selected.emailDraft || {}), to: event.target.value, status: "draft" },
                        })
                      }
                      placeholder="To"
                    />
                    <input
                      className="rounded-lg border border-[#223758] bg-[#0c172b] px-3 py-2 text-sm text-white"
                      defaultValue={selected.emailDraft?.subject || ""}
                      key={`${selected.id}-subject`}
                      onBlur={(event) =>
                        patchSelected({
                          emailDraft: { ...(selected.emailDraft || {}), subject: event.target.value, status: "draft" },
                        })
                      }
                      placeholder="Subject"
                    />
                    <textarea
                      className="min-h-48 rounded-lg border border-[#223758] bg-[#0c172b] px-3 py-2 text-sm text-slate-100"
                      defaultValue={selected.emailDraft?.body || ""}
                      key={`${selected.id}-body`}
                      onBlur={(event) =>
                        patchSelected({
                          emailDraft: { ...(selected.emailDraft || {}), body: event.target.value, status: "draft" },
                        })
                      }
                    />
                  </div>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-black text-emerald-200"
                      disabled={isPending || (crewWorkflow && (!selected.dispatch?.contractorCopy?.customerCleared || Boolean(selected.dispatchHold) || selected.dispatch.status === "sent" || selected.dispatch.status === "send_uncertain"))}
                      onClick={() =>
                        patchSelected(
                          { action: "approve_email", reviewedDraftAt: selected.emailDraft?.updatedAt },
                          "Reviewed and approved. Send when the crew, scope, and subcontractor not-to-exceed look right."
                        )
                      }
                      type="button"
                    >
                      <CheckCircle2 className="mr-2 inline size-3.5" />
                      Approve draft
                    </button>
                    <button
                      className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-black text-white disabled:opacity-50"
                      disabled={isPending || selected.emailDraft?.status !== "approved" || !selected.emailDraft?.reviewedAt || (crewWorkflow && (Boolean(selected.dispatchHold) || selected.dispatch?.status === "send_uncertain"))}
                      onClick={sendEmail}
                      type="button"
                    >
                      <Send className="mr-2 inline size-3.5" />
                      {selected.dispatch?.status === "pending_review" || selected.dispatch?.status === "assigned"
                        ? "Send approved dispatch"
                        : "Send approved email"}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#1f304d] bg-[#111f38] p-5">
                  <h3 className="font-black text-white">mHelpDesk field mapping</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Status: {selected.mhelpdeskPush?.status || "needs_connection"}
                  </p>
                  <dl className="mt-4 grid gap-2 text-sm">
                    {Object.entries(selected.mhelpdeskPush?.fieldMap || {}).map(([key, value]) => (
                      <div className="grid grid-cols-[140px_1fr] gap-3 rounded-lg bg-[#0c172b] px-3 py-2" key={key}>
                        <dt className="font-black uppercase tracking-wide text-[10px] text-slate-500">{key}</dt>
                        <dd className="font-semibold text-slate-200">{String(value ?? "—")}</dd>
                      </div>
                    ))}
                  </dl>
                  <button
                    className="mt-4 rounded-lg border border-[#2b4168] px-3 py-2 text-xs font-black text-slate-200"
                    disabled={isPending}
                    onClick={() =>
                      patchSelected({ action: "stage_mhelpdesk" }, "mHelpDesk payload staged with correct field map.")
                    }
                    type="button"
                  >
                    Stage mHelpDesk update
                  </button>
                  {selected.mhelpdeskPush?.error ? (
                    <p className="mt-3 text-xs font-semibold text-orange-300">{selected.mhelpdeskPush.error}</p>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">
                      Connect mHelpDesk in Settings. Email-bridge mode uses Gmail alerts; session sync stages mapped
                      fields for push once your tenant connector is available.
                    </p>
                  )}
                </div>
              </section>
            </>
          ) : (
            <div className="rounded-xl border border-[#1f304d] bg-[#111f38] p-8 text-sm text-slate-400">
              No job intake records yet. Sync Gmail or paste a job email below.
            </div>
          )}

          <section className="rounded-xl border border-[#1f304d] bg-[#111f38] p-5">
            <h3 className="font-black text-white">Paste a job / work-order email</h3>
            <p className="mt-1 text-xs text-slate-500">
              Useful for mHelpDesk emails, dispatch forwards, or any assignment text.
            </p>
            <textarea
              className="mt-3 min-h-40 w-full rounded-lg border border-[#223758] bg-[#0c172b] p-3 text-sm text-slate-100"
              onChange={(event) => setManualText(event.target.value)}
              placeholder="Paste the full email or work order text..."
              value={manualText}
            />
            <button
              className="mt-3 rounded-lg bg-orange-500 px-4 py-2 text-sm font-black text-white disabled:opacity-50"
              disabled={isPending || !manualText.trim()}
              onClick={importManual}
              type="button"
            >
              Parse and add to list
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
