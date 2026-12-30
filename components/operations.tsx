"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { endOfBusinessWeek, money, startOfBusinessWeek } from "../lib/business";
import {
  closeoutFlags,
  documentState,
  workflow,
  norm,
  cents,
  type Entry,
  type Kind,
  type Register,
} from "../lib/operations";
import { dailyDesk, type DeskIntake } from "../lib/daily-desk";
import { workOrderNextAction } from "../src/lib/operational-views";
import Editor, { emptyEntry, names } from "./operations-editor";
import "./operations.css";

type Job = {
  id: string;
  order: string;
  title: string;
  client: string;
  state: string;
  crew: string;
  source: string;
  status: string;
  date: string;
  due: string;
  requested: string;
  scope: string;
  priority: string;
  trade: string;
  limit: number | null;
  completed: boolean;
  after: boolean;
  issued: boolean;
};
type Financial = {
  id: string;
  number: string;
  client: string;
  jobId: string;
  status: string;
  total: number;
  balance: number;
  paid: number | null;
  due: string;
};
type Sub = {
  id: string;
  name: string;
  status: string;
  w9: boolean;
  coi: boolean;
  expiration: string;
  agreement: boolean;
};
type Props = {
  register: Register;
  intake: DeskIntake[];
  today: string;
  local: boolean;
  jobs: Job[];
  invoices: Financial[];
  quotes: Financial[];
  subs: Sub[];
  receipts: number;
};
const views = {
  daily: "Daily desk",
  overview: "Overview",
  dispatch: "Dispatches",
  commitments: "Deadlines",
  blocked: "Waiting / blocked",
  closeout: "Closeout",
  compliance: "Compliance",
  estimating: "Estimating",
  invoicing: "Invoicing",
  deposits: "Deposits",
  reviews: "Weekly reviews",
};
type View = keyof typeof views;
function Grid({
  head,
  rows,
  empty = "No matching records.",
}: {
  head: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  const [page, setPage] = useState(0),
    last = Math.max(0, Math.ceil(rows.length / 20) - 1),
    at = Math.min(page, last);
  if (!rows.length) return <p className="ops-empty">{empty}</p>;
  return (
    <>
      <div className="ops-scroll">
        <table>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(at * 20, (at + 1) * 20).map((r, i) => (
              <tr key={i}>
                {r.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {last > 0 && (
        <div className="ops-pager">
          <button disabled={at === 0} onClick={() => setPage(at - 1)}>
            Previous
          </button>
          <span>
            {at * 20 + 1}–{Math.min((at + 1) * 20, rows.length)} of{" "}
            {rows.length}
          </span>
          <button disabled={at === last} onClick={() => setPage(at + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  );
}
function Group({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ops-group">
      <div className="ops-bar">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Evidence({ value }: { value: string }) {
  if (!value) return <>—</>;
  if (/^https?:\/\/\S+$/.test(value))
    return (
      <a href={value} target="_blank" rel="noreferrer">
        Open source
      </a>
    );
  return <>{value}</>;
}
export default function Operations(p: Props) {
  const query = useSearchParams(),
    router = useRouter(),
    raw = query.get("view") ?? "overview";
  const view: View =
    raw === "bids"
      ? "estimating"
      : raw === "receivables"
        ? "invoicing"
        : Object.hasOwn(views, raw)
          ? (raw as View)
          : "overview";
  const state = query.get("state") ?? "",
    client = query.get("customer") ?? "",
    term = query.get("q") ?? "",
    trade = query.get("type") ?? "",
    priority = query.get("urgency") ?? "";
  function updateFilter(key: string, value: string) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
  }
  const [editor, edit] = useState<Entry | null>(null),
    [message, notify] = useState(""),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    revision = useRef(p.register.revision);
  useEffect(() => {
    revision.current = p.register.revision;
  }, [p.register.revision]);
  const [lane, setLane] = useState("All");
  const queue = dailyDesk(p.intake, p.jobs, p.quotes, p.invoices, p.register.entries, p.today);
  useEffect(() => { if (view !== "daily") return; const t = setInterval(() => router.refresh(), 60_000); return () => clearInterval(t); }, [view, router]);
  const entries = p.register.entries,
    by = (kind: Kind) => entries.filter((r) => r.kind === kind);
  const clients = Array.from(
    new Set(
      [...p.jobs, ...p.invoices, ...p.quotes]
        .map((j) => j.client)
        .concat(by("deposit").map((r) => r.scope)),
    ),
  ).sort();
  const filtered = (s: string) => norm(s).includes(norm(term));
  const add = (kind: Kind, values: Partial<Entry> = {}) =>
    edit({ ...emptyEntry(kind), ...values });
  const newButton = (kind: Kind, label: string, extra: Partial<Entry> = {}) => (
    <button onClick={() => add(kind, extra)}>{label}</button>
  );
  const save = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, revision: revision.current }),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || "Could not save.");
    revision.current = result.revision;
    notify(
      payload.action === "import"
        ? "Imported private records. " +
            result.added +
            " new core records added."
        : "Saved.",
    );
    router.refresh();
  };
  const importFile = async (file: File) => {
    setBusy(true);
    try {
      if (file.size > 12_000_000) throw Error("Use a pack smaller than 12 MB.");
      await save({ action: "import", pack: JSON.parse(await file.text()) });
    } catch (e) {
      notify(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const audited = (j: Job) =>
    by("closeout").filter(
      (r) =>
        norm(r.scope) === norm(j.client) && norm(r.order) === norm(j.order),
    );
  const enriched = p.jobs.map((j) => ({
    ...j,
    flags: closeoutFlags(j.status, j.completed, j.after, j.issued, audited(j)),
  }));
  const active = enriched.filter(
    (j) =>
      ![
        "Closed",
        "Cancelled",
        "Paid",
        "Invoiced",
        "Completed by Sub",
        "Ready to Invoice",
      ].includes(j.status) && !j.completed,
  );
  const flagged = enriched
    .filter((j) => j.flags.length)
    .sort(
      (a, b) =>
        Number(b.flags.some((f) => f.includes("billing"))) -
        Number(a.flags.some((f) => f.includes("billing"))),
    );
  const doc = by("document"),
    deposits = by("deposit"),
    alloc = by("allocation");
  const actionDocs = doc.filter(
    (r) =>
      !["Received", "Verified", "Exempt"].includes(documentState(r, p.today)),
  );
  const issued = p.invoices.filter(
    (i) => !["void", "draft"].includes(i.status),
  );
  const snapshot = (status: string) =>
    by("snapshot")
      .filter(
        (r) =>
          r.status === status &&
          r.date <= p.today &&
          (status !== "YTD revenue" ||
            r.date.slice(0, 4) === p.today.slice(0, 4)),
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
  const reported = snapshot("YTD revenue"),
    ar = snapshot("Accounts receivable"),
    collected = snapshot("YTD collections");
  const cash =
    deposits
      .filter(
        (d) =>
          d.status === "Bank cleared" &&
          d.date.slice(0, 4) === p.today.slice(0, 4) &&
          d.date <= p.today,
      )
      .reduce((n, d) => n + cents(d.amount), 0) / 100;
  const unmatched = deposits.filter((d) => d.status === "Bank match pending");
  const scopes = Array.from(
    new Set(
      deposits.filter((d) => d.status === "Bank cleared").map((d) => d.scope),
    ),
  );
  const wstart = startOfBusinessWeek(p.today),
    wend = endOfBusinessWeek(p.today);
  const weekly = by("review"),
    weekRows = weekly.filter((r) => r.date >= wstart && r.date <= wend);
  const matchesJobFields = (j?: Job) =>
    (!state || j?.state === state) &&
    (!trade || j?.trade === trade) &&
    (!priority || j?.priority === priority);
  const filterJob = (j: Job) =>
    (!client || j.client === client) &&
    matchesJobFields(j) &&
    filtered(
      [j.order, j.title, j.crew, j.status, j.scope, j.client, j.state].join(
        " ",
      ),
    );
  const jobLink = (j: Job) => (
    <Link href={"/work-orders/" + j.id}>{j.order || j.title}</Link>
  );
  const gridFilters = (showState: boolean) => (
    <div className="ops-filters">
      <label>
        Client
        <select
          aria-label="Client"
          value={client}
          onChange={(e) => updateFilter("customer", e.target.value)}
        >
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {showState && (
        <label>
          State
          <select
            aria-label="State"
            value={state}
            onChange={(e) => updateFilter("state", e.target.value)}
          >
            <option value="">All states</option>
            {Array.from(new Set(p.jobs.map((j) => j.state).filter(Boolean)))
              .sort()
              .map((s) => (
                <option key={s}>{s}</option>
              ))}
          </select>
        </label>
      )}
      {showState && (
        <>
          <label>
            Trade
            <select
              aria-label="Trade"
              value={trade}
              onChange={(e) => updateFilter("type", e.target.value)}
            >
              <option value="">All trades</option>
              {Array.from(new Set(p.jobs.map((j) => j.trade).filter(Boolean)))
                .sort()
                .map((t) => (
                  <option key={t}>{t}</option>
                ))}
            </select>
          </label>
          <label>
            Priority
            <select
              aria-label="Priority"
              value={priority}
              onChange={(e) => updateFilter("urgency", e.target.value)}
            >
              <option value="">All priorities</option>
              {["low", "normal", "urgent", "emergency"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        Search
        <input
          value={term}
          onChange={(e) => updateFilter("q", e.target.value)}
          placeholder="Number, name or status"
        />
      </label>
    </div>
  );
  const recordLink = (r: Entry) => (
    <button className="ops-text" onClick={() => edit(r)}>
      {r.label}
    </button>
  );
  const recordGrid = (records: Entry[], kind: Kind) => (
    <Grid
      head={[
        "Record",
        "Scope / work order",
        "Status",
        "Date",
        ...(["rate", "snapshot"].includes(kind) ? ["Amount"] : []),
        "Notes / source",
      ]}
      rows={records.map((r) => [
        recordLink(r),
        [r.scope, r.order].filter(Boolean).join(" · "),
        kind === "document" ? documentState(r, p.today) : r.status,
        r.date || "—",
        ...(["rate", "snapshot"].includes(kind) ? [money(r.amount)] : []),
        <>
          {r.note} <Evidence value={r.source} /> {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noreferrer">Open document</a>}
        </>,
      ])}
    />
  );
  const financialGrid = (rows: Financial[], invoicing: boolean) => (
    <Grid
      head={[
        "Reference",
        "Client",
        "Work order",
        "Status",
        "Amount",
        ...(invoicing ? ["Recorded paid", "Open", "Due"] : ["Valid until"]),
      ]}
      rows={rows
        .filter(
          (r) =>
            (!client || r.client === client) &&
            matchesJobFields(p.jobs.find((j) => j.id === r.jobId)) &&
            filtered(r.number + " " + r.client + " " + r.status),
        )
        .map((r) => {
          const j = p.jobs.find((j) => j.id === r.jobId);
          return [
            <Link href={(invoicing ? "/invoices/" : "/quotes/") + r.id}>
              {r.number}
            </Link>,
            r.client,
            j ? jobLink(j) : "—",
            r.status,
            money(r.total),
            ...(invoicing
              ? [
                  r.paid == null ? "Unverified" : money(r.paid),
                  money(r.balance),
                  r.due || "—",
                ]
              : [r.due || "—"]),
          ];
        })}
    />
  );
  const target = (v: View) => {
    const params = new URLSearchParams({ view: v });
    for (const [key, value] of Object.entries({
      customer: client,
      state,
      type: trade,
      urgency: priority,
      q: term,
    })) {
      if (value) params.set(key, value);
    }
    return "/operations?" + params.toString();
  };
  const metric = (label: string, value: string, detail: string) => (
    <article className="ops-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
  return (
    <main className="ops">
      <header className="ops-header">
        <div>
          <p>FORTIFIED FENCE &amp; WELD</p>
          <h1>National Operations</h1>
        </div>
        {p.local && (
          <>
            <button disabled={busy} onClick={() => input.current?.click()}>
              {busy ? "Importing…" : "Import operating records"}
            </button>
            <input
              ref={input}
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                if (e.target.files?.[0]) void importFile(e.target.files[0]);
              }}
            />
          </>
        )}
      </header>
      <nav className="ops-tabs" aria-label="Operations views">
        {Object.entries(views).map(([v, label]) => (
          <Link
            key={v}
            aria-current={v === view ? "page" : undefined}
            href={target(v as View)}
          >
            {label}
          </Link>
        ))}
      </nav>
      {message && <p role="status">{message}</p>}
      {view === "daily" && (
        <Group title="Daily operations desk" action={<button onClick={() => router.refresh()}>Refresh</button>}>
          <p>Live workspace action queue. Verify source records, scope, prices and the latest correspondence before approving anything. A draft is not sent, and a tracker balance is not a bank receipt.</p>
          <div className="ops-actions">
            {["All","Dispatch","Quotes","Follow-ups","Closeout","Invoices"].map(name => <button key={name} aria-pressed={lane===name} onClick={()=>setLane(name)}>{name} ({queue.filter(a=>name==="All" || a.lane===name).length})</button>)}
          </div>
          {!queue.length && <p className="ops-empty">No actions from connected or imported records. <Link href="/job-sources">Connect job sources</Link>.</p>}
          <Grid head={["Priority","Action / record","Evidence and next step","Open"]} rows={queue.filter(a=>lane==="All" || a.lane===lane).map(a=>[
            a.priority>=85?"High":"Review",
            <div><strong>{a.label}</strong><p>{a.subject}</p>{a.date && <small>{a.date}</small>}</div>,
            <div>{a.detail}{a.draft && <details><summary>Suggested follow-up draft (not sent)</summary><p>{a.draft}</p><button onClick={()=>navigator.clipboard.writeText(a.draft!).then(()=>notify("Draft copied. Review recipient and latest correspondence before sending.")).catch(()=>notify("Copy unavailable; select the draft text."))}>Copy draft</button></details>}</div>,
            <div><Link href={a.href}>Open record</Link>{a.secondary && <p><Link href={a.secondary.href}>{a.secondary.label}</Link></p>}</div>,
          ])} />
        </Group>
      )}
      {view === "overview" && (
        <>
          <div className="ops-metrics">
            {metric(
              "YTD revenue",
              reported ? money(reported.amount) : "No report",
              reported
                ? reported.label + " · " + reported.date
                : "Add an accounting snapshot",
            )}
            {metric(
              "Bank-cleared collections",
              money(cash),
              scopes.join(", ") + " · tracked deposits YTD",
            )}
            {metric(
              "Reported receivables",
              ar ? money(ar.amount) : "No report",
              ar ? ar.label + " · " + ar.date : "Add an accounting snapshot",
            )}
            {metric(
              "Tracked invoice balance",
              money(issued.reduce((n, i) => n + cents(i.balance), 0) / 100),
              issued.length + " issued invoices in this workspace",
            )}
          </div>
          <Group title="Next actions">
            <div className="ops-actions">
              {(
                [
                  [flagged.length, "Check completed jobs", "closeout"],
                  [
                    active.filter((j) => !j.crew).length,
                    "Review unassigned dispatches",
                    "dispatch",
                  ],
                  [
                    actionDocs.length,
                    "Review compliance documents",
                    "compliance",
                  ],
                  [
                    unmatched.length,
                    "Verify deposit notices against bank",
                    "deposits",
                  ],
                  [
                    weekRows.filter((r) => r.status !== "Completed").length ||
                      (weekRows.length ? 0 : 1),
                    "Review this week’s SOP and pricing",
                    "reviews",
                  ],
                ] as const
              ).map(([n, label, v]) => (
                <Link key={v} href={target(v)}>
                  <b>{n}</b>
                  {label}
                </Link>
              ))}
            </div>
          </Group>
          <Group
            title="Accounting snapshots"
            action={newButton("snapshot", "Add report", { date: p.today })}
          >
            <p>
              Company-wide reports carry their own as-of dates. Bank-cleared
              deposits and invoice payments can describe the same receipt.
              Compare them before posting.
            </p>
            <p>
              Company-wide YTD collections:{" "}
              {collected
                ? money(collected.amount) + " · " + collected.date
                : "Unverified"}
              . Payments entered against invoices this year: {money(p.receipts)}
              .
            </p>
            {recordGrid(
              by("snapshot").sort((a, b) => b.date.localeCompare(a.date)),
              "snapshot",
            )}
          </Group>
        </>
      )}
      {(view === "commitments" || view === "blocked") && (
        <>
          {gridFilters(true)}
          <Group
            title={
              view === "commitments"
                ? "Work order deadlines"
                : "Work awaiting information"
            }
          >
            {view === "commitments" ? (
              <>
                <p>
                  Check the client work order to confirm the arrival window.
                </p>
                <Grid
                  head={[
                    "Work order",
                    "Client / state",
                    "Requested",
                    "Scheduled",
                    "Due",
                  ]}
                  rows={active
                    .filter(filterJob)
                    .filter((j) => j.date || j.due || j.requested)
                    .sort((a, b) =>
                      (a.due || a.date || a.requested).localeCompare(
                        b.due || b.date || b.requested,
                      ),
                    )
                    .map((j) => [
                      jobLink(j),
                      [j.client, j.state].filter(Boolean).join(" · "),
                      j.requested || "—",
                      j.date || "—",
                      j.due || "—",
                    ])}
                />
              </>
            ) : (
              <Grid
                head={[
                  "Work order",
                  "Client / state",
                  "Needs attention",
                  "Next action",
                ]}
                rows={active.filter(filterJob).flatMap((j) => {
                  const reasons = [
                    !j.scope && "Missing scope",
                    j.limit === null && "Verify pricing limit",
                    [
                      "Needs Site Info",
                      "Waiting on Sub Quote",
                      "Quote Needed",
                      "Needs Review",
                    ].includes(j.status) && j.status,
                  ].filter(Boolean);
                  return reasons.length
                    ? [
                        [
                          jobLink(j),
                          [j.client, j.state].filter(Boolean).join(" · "),
                          reasons.join(" · "),
                          workOrderNextAction(j.status),
                        ],
                      ]
                    : [];
                })}
              />
            )}
          </Group>
        </>
      )}
      {view === "dispatch" && (
        <>
          {gridFilters(true)}
          <Group
            title="Active dispatches"
            action={<Link href="/work-orders/new">New work order</Link>}
          >
            <Grid
              head={[
                "Work order",
                "Location / scope",
                "Client",
                "Crew",
                "Status / next action",
              ]}
              rows={active.filter(filterJob).map((j) => [
                jobLink(j),
                [j.state, j.title].filter(Boolean).join(" · "),
                j.client,
                j.crew || (
                  <Link href={"/work-orders/" + j.id}>Assign crew</Link>
                ),
                <>
                  {j.status} · {workOrderNextAction(j.status)}
                  <details>
                    <summary>Field procedure</summary>
                    {workflow(j.client, j.source)}
                  </details>
                </>,
              ])}
            />
          </Group>
          <Link href="/work-orders">All work orders</Link>
        </>
      )}
      {view === "closeout" && (
        <>
          {gridFilters(true)}
          <Group
            title="Completed jobs needing evidence"
            action={newButton("closeout", "Record evidence")}
          >
            <Grid
              head={[
                "Work order",
                "Client / state",
                "Next action",
                "Field record",
              ]}
              rows={flagged.filter(filterJob).map((j) => [
                jobLink(j),
                j.client + " · " + (j.state || "Unverified"),
                j.flags.join(" · "),
                <button
                  onClick={() =>
                    add("closeout", {
                      scope: j.client,
                      order: j.order,
                      label: j.title,
                      date: p.today,
                      status: j.flags[0].includes("photos")
                        ? "Photos verified"
                        : "Invoice submitted",
                    })
                  }
                >
                  Record evidence
                </button>,
              ])}
            />
          </Group>
          <Group title="Closeout evidence">
            {recordGrid(
              by("closeout").filter(
                (r) =>
                  (!client || r.scope === client) &&
                  (!state ||
                    p.jobs.some(
                      (j) =>
                        j.order === r.order &&
                        j.client === r.scope &&
                        j.state === state,
                    )) &&
                  filtered(r.order + " " + r.label + " " + r.status),
              ),
              "closeout",
            )}
          </Group>
        </>
      )}
      {view === "compliance" && (
        <>
          <Group
            title="Document register"
            action={newButton("document", "Add document")}
          >
            <Link href="/company-documents">Fortified company documents</Link>
            <p>
              Track the document source, request or receipt, and expiration.
              Expirations within 30 days appear here.
            </p>
            {recordGrid(
              [...doc].sort((a, b) =>
                (a.date || "9999").localeCompare(b.date || "9999"),
              ),
              "document",
            )}
          </Group>
          <Group
            title="Contractor onboarding"
            action={<Link href="/subcontractors/new">New subcontractor</Link>}
          >
            <Grid
              head={[
                "Contractor",
                "Routing status",
                "W-9",
                "COI / expiration",
                "Agreement",
              ]}
              rows={p.subs.map((s) => [
                <Link href={"/subcontractors/" + s.id}>{s.name}</Link>,
                s.status || "Verify routing",
                s.w9 ? "Received" : "Verify",
                s.expiration
                  ? (s.expiration < p.today ? "Expired · " : "Expires · ") +
                    s.expiration
                  : s.coi
                    ? "Received · verify expiry"
                    : "Verify",
                s.agreement ? "Signed" : "Verify",
              ])}
            />
          </Group>
        </>
      )}
      {view === "estimating" && (
        <>
          {gridFilters(true)}
          <Group
            title="Estimates"
            action={<Link href="/quotes/new">New estimate</Link>}
          >
            {financialGrid(p.quotes, false)}
          </Group>
          <Group title="Work orders awaiting pricing">
            <Grid
              head={["Work order", "Client", "Status", "Next action"]}
              rows={active
                .filter((j) => /Quote|Site Info/.test(j.status) && filterJob(j))
                .map((j) => [
                  jobLink(j),
                  j.client,
                  j.status,
                  workOrderNextAction(j.status),
                ])}
            />
          </Group>
          {[
            "Standard",
            "Job exception",
            "Historical benchmark",
            "Proposed",
            "Superseded",
          ].map((s) => (
            <Group
              key={s}
              title={
                s === "Standard"
                  ? "Standard rates"
                  : s === "Job exception"
                    ? "Job-specific exceptions"
                    : s + " pricing"
              }
              action={newButton("rate", "Add rate", { status: s })}
            >
              {recordGrid(
                by("rate").filter(
                  (r) =>
                    r.status === s &&
                    (!client || !r.scope || r.scope === client) &&
                    filtered(r.label + " " + r.order),
                ),
                "rate",
              )}
            </Group>
          ))}
        </>
      )}
      {view === "invoicing" && (
        <>
          {gridFilters(true)}
          <Group
            title="Invoices"
            action={<Link href="/invoices/new">New invoice</Link>}
          >
            {financialGrid(p.invoices, true)}
          </Group>
          <Group title="Billing follow-up">
            <Grid
              head={["Work order", "Client", "Next action"]}
              rows={flagged
                .filter(
                  (j) =>
                    j.flags.some((f) => !f.includes("photos")) && filterJob(j),
                )
                .map((j) => [
                  jobLink(j),
                  j.client,
                  j.flags.filter((f) => !f.includes("photos")).join(" · "),
                ])}
            />
          </Group>
          <Link href={target("deposits")}>Match deposit notices</Link>
        </>
      )}
      {view === "deposits" && (
        <>
          {gridFilters(false)}
          <Group
            title="Deposit reconciliation"
            action={newButton("deposit", "Add deposit", { date: p.today })}
          >
            <p>
              Match each remittance line to an invoice. A bank match confirms
              receipt. Record a payment in the invoice only after checking
              whether it was already applied.
            </p>
            <Grid
              head={[
                "Deposit / client",
                "Bank status",
                "Amount",
                "Unallocated",
                "Invoice matches",
              ]}
              rows={deposits
                .filter(
                  (d) =>
                    (!client || d.scope === client) &&
                    filtered(d.label + " " + d.scope + " " + d.status),
                )
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((d) => {
                  const lines = alloc.filter((r) => r.parent === d.id);
                  return [
                    <>
                      {recordLink(d)}
                      <small>
                        {d.scope} · {d.date}
                      </small>
                    </>,
                    d.status,
                    money(d.amount),
                    money(
                      (cents(d.amount) -
                        lines.reduce((n, r) => n + cents(r.amount), 0)) /
                        100,
                    ),
                    <details>
                      <summary>
                        {lines.length} allocation{lines.length === 1 ? "" : "s"}
                      </summary>
                      {lines.map((r) => (
                        <div key={r.id}>
                          {recordLink(r)} · {money(r.amount)} · {r.status}
                          {r.order ? " · WO " + r.order : ""}
                          {r.note && <small>{r.note}</small>}
                        </div>
                      ))}
                      {newButton("allocation", "Match invoice", {
                        parent: d.id,
                        scope: d.scope,
                        date: d.date,
                      })}
                    </details>,
                  ];
                })}
            />
          </Group>
        </>
      )}
      {view === "reviews" && (
        <Group
          title="Weekly SOP and pricing reviews"
          action={newButton("review", "Add review", {
            label: "Weekly SOP and pricing review",
            date: p.today,
            scope: "Owner",
          })}
        >
          <p>
            Week of {wstart}. Review job notes, field procedures, supplier
            pricing and exceptions. Record the decision and source before
            changing a standard rate.
          </p>
          {weekRows.length === 0 && <p>This week’s review is open.</p>}
          {recordGrid(
            [...weekly].sort((a, b) => b.date.localeCompare(a.date)),
            "review",
          )}
        </Group>
      )}
      {editor && (
        <Editor
          key={editor.id}
          initial={editor}
          entries={entries}
          companies={clients}
          crews={p.subs.map((s) => s.name)}
          invoices={p.invoices}
          orders={p.jobs.map((j) => j.order)}
          onSave={(entry) => {
            if (entry.kind === "document" && !entry.parent) {
              const matches = p.subs.filter(s => norm(s.name) === norm(entry.scope));
              if (matches.length === 1) return save({ action: "save", entry: {...entry, parent: matches[0].id} });
            }
            return save({ action: "save", entry });
          }}
          onRemove={(id) => save({ action: "removeAllocation", id })}
          onClose={() => edit(null)}
        />
      )}
    </main>
  );
}
