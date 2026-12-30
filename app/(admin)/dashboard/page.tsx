import Link from "next/link";
import { BriefcaseBusiness, CalendarDays, ClipboardPlus, DollarSign, Hammer, Inbox, Map, Plug, RadioTower, Workflow } from "lucide-react";
import { Badge, ErrorNotice } from "../../../components/ui";
import { displayValue, formatDate, money } from "../../../lib/business";
import { fetchDashboardMetrics } from "../../../lib/data";
import { loadMhelpdeskConnection } from "../../../lib/integrations/mhelpdesk";
import { loadTruesourceConnection } from "../../../lib/integrations/truesource";
import { loadGoogleConnection } from "../../../lib/integrations/google";
import { loadDispatchMonitorState } from "../../../lib/integrations/dispatch-monitor";
import { loadJobIntakeStore } from "../../../lib/integrations/job-intake";
import { inboxCounts, loadEmailInboxStore } from "../../../lib/integrations/email-inbox";

function QueueCard({
  href,
  label,
  value,
  detail,
}: {
  href: string;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Link href={href} className="app-queue rounded-xl border border-[#2a4063] bg-[#13233f] p-5 hover:border-orange-400">
      <p className="app-label text-xs font-black uppercase tracking-wide text-orange-200">{label}</p>
      <p className="app-value mt-2 text-3xl font-black text-white">{value}</p>
      <p className="mt-2 text-sm font-semibold text-slate-200">{detail}</p>
      <p className="mt-3 text-sm font-black text-orange-300">Open →</p>
    </Link>
  );
}

function DashboardPanel({
  title,
  action,
  children,
  icon: Icon,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  icon: typeof CalendarDays;
}) {
  return (
    <section className="app-panel rounded-xl border border-[#2a4063] bg-[#111f38]">
      <div className="app-panel-head flex items-center justify-between border-b border-[#2a4063] px-5 py-4">
        <div className="flex items-center gap-2">
          <Icon className="size-4 text-orange-400" />
          <h2 className="font-black uppercase tracking-wide text-white">{title}</h2>
        </div>
        {action}
      </div>
      <div className="app-panel-body p-5">{children}</div>
    </section>
  );
}

export default async function DashboardPage() {
  const { metrics, recentWorkOrders, upcomingJobs, invoiceAttention, error } = await fetchDashboardMetrics();
  const [mhelpdesk, truesource, gmail, intake, inbox, dispatchMonitor] = await Promise.all([
    loadMhelpdeskConnection(),
    loadTruesourceConnection(),
    loadGoogleConnection(),
    loadJobIntakeStore(),
    loadEmailInboxStore(),
    loadDispatchMonitorState(),
  ]);
  const dispatched = intake.records.filter((row) => row.dispatch?.status === "sent" || row.dispatch?.status === "assigned").length;
  const pendingReview = intake.records.filter((row) => row.dispatch?.status === "pending_review").length;
  const waitingOnCrew = intake.records.filter((row) => row.dispatch?.status === "needs_contractor").length;
  const activeJobs = Number(metrics.openWorkOrders ?? 0) || intake.records.filter((row) => row.status !== "dismissed").length;
  const quoteDesk = Number(metrics.jobsNeedingQuotes ?? 0) || intake.records.filter((row) => row.category === "quoted" || row.category === "invitation_to_bid").length;
  const mailCounts = inboxCounts(inbox.messages);

  const sources = [
    {
      name: "mHelpDesk",
      href: "/job-sources",
      icon: Workflow,
      connected: Boolean(mhelpdesk),
      detail: mhelpdesk?.email || "Connect the account that emails you new jobs",
    },
    {
      name: "TrueSource",
      href: "/job-sources",
      icon: RadioTower,
      connected: Boolean(truesource),
      detail: truesource?.email || "Affiliate Connect assignments from national accounts",
    },
    {
      name: "Gmail",
      href: "/job-sources",
      icon: Inbox,
      connected: Boolean(gmail),
      detail: gmail?.email || "Needed for email-bridge imports",
    },
  ];

  return (
    <div className="app-page mx-auto grid max-w-7xl gap-6">
      <header className="app-hero flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="app-kicker text-xs font-black uppercase tracking-[0.2em] text-orange-300">Command Center</p>
          <h1 className="app-title mt-2 text-3xl font-black text-white md:text-4xl">Fortified Command Center</h1>
          <p className="app-copy mt-2 max-w-2xl text-base font-semibold text-slate-200">
            mHelpDesk, Affiliate Connect, and Gmail stay under watch. A new work order is prepared for review before anyone is assigned or emailed. The contractor sees only the lower limit and job details you choose.
          </p>
        </div>
        <div className="app-actions flex flex-wrap gap-2">
          <Link className="app-btn app-btn-primary inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 font-black" href="/subcontractor-map"><Map className="size-4" />Subcontractor Map</Link>
          <Link className="app-btn app-btn-primary rounded-lg px-4 py-2 font-black" href="/operations?view=daily">Daily Operations Desk</Link>
          <Link className="app-btn app-btn-secondary rounded-lg px-4 py-2 font-black" href="/operations">National Operations</Link>
          <Link className="app-btn app-btn-primary inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-black text-slate-950 hover:bg-orange-400" href="/work-orders/new">
            <ClipboardPlus className="size-4" />
            New work order
          </Link>
          <Link className="app-btn app-btn-secondary inline-flex items-center gap-2 rounded-lg border border-slate-500 bg-[#13233f] px-4 py-2 text-sm font-black text-white hover:border-orange-300" href="/job-intake">
            <Inbox className="size-4" />
            Job Intake
          </Link>
          <Link className="app-btn app-btn-secondary inline-flex items-center gap-2 rounded-lg border border-slate-500 bg-[#13233f] px-4 py-2 text-sm font-black text-white hover:border-orange-300" href="/job-sources">
            <Plug className="size-4" />
            Job sources
          </Link>
        </div>
      </header>
      <ErrorNotice message={error} />

      <section className="app-grid-3 grid gap-3 lg:grid-cols-3">
        {sources.map((source) => {
          const Icon = source.icon;
          return (
            <Link key={source.name} href={source.href} className="app-source flex items-center gap-3 rounded-xl border border-[#2a4063] bg-[#13233f] p-4 hover:border-orange-400">
              <span className="app-icon flex size-11 items-center justify-center rounded-lg bg-[#0c172b] text-orange-300">
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-white">{source.name}</span>
                  <span className={`app-badge rounded-full px-2 py-0.5 text-[11px] font-black uppercase ${source.connected ? "app-badge-ok bg-emerald-500/20 text-emerald-200" : "bg-slate-700 text-slate-100"}`}>
                    {source.connected ? "Connected" : "Not set up"}
                  </span>
                </span>
                <span className="mt-1 block truncate text-sm font-semibold text-slate-200">{source.detail}</span>
              </span>
              <span className="text-sm font-black text-orange-300">{source.connected ? "Manage" : "Set up"}</span>
            </Link>
          );
        })}
      </section>

      <section className="app-grid-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <QueueCard href="/jobs" label="Active jobs" value={String(activeJobs)} detail="Open work on the board" />
        <QueueCard href="/job-intake" label="Needs review" value={String(pendingReview)} detail={dispatchMonitor.enabled ? `${dispatched} dispatched · ${waitingOnCrew} need a crew` : "Watching is paused"} />
        <QueueCard href="/email-inbox" label="Mailbox" value={String(inbox.messages.length)} detail={`${mailCounts.invitation_to_bid} bids · ${mailCounts.quoted} quoted · ${mailCounts.approved_quote} approved`} />
        <QueueCard href="/jobs" label="Quote desk" value={String(quoteDesk)} detail="Needs a number or site facts" />
      </section>

      <section className="app-grid-2 grid gap-6 xl:grid-cols-[0.8fr_1.7fr]">
        <DashboardPanel
          title="Today's Schedule"
          icon={CalendarDays}
          action={<Link className="text-sm font-black text-orange-300 hover:text-orange-200" href="/planner">View all</Link>}
        >
          {upcomingJobs.length ? (
            <div className="grid gap-3">
              {upcomingJobs.slice(0, 4).map((row) => (
                <Link className="app-row rounded-xl border border-[#2a4063] bg-[#0c172b] p-3 hover:border-orange-400" href={`/work-orders/${String(row.id)}`} key={String(row.id)}>
                  <p className="font-black text-white">{displayValue(row, "title")}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-200">Scheduled {formatDate(row.scheduled_date)}</p>
                </Link>
              ))}
            </div>
          ) : (
            <p className="font-semibold text-slate-200">Schedule is clear. Pull a job from intake.</p>
          )}
        </DashboardPanel>

        <DashboardPanel
          title="Select a job"
          icon={Hammer}
          action={<Link className="text-sm font-black text-orange-300 hover:text-orange-200" href="/jobs">See board</Link>}
        >
          {recentWorkOrders.length ? (
            <div className="grid gap-3">
              {recentWorkOrders.slice(0, 5).map((row) => (
                <Link className="app-row rounded-xl border border-[#2a4063] bg-[#0c172b] p-4 hover:border-orange-400" href={`/work-orders/${String(row.id)}`} key={String(row.id)}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-black text-white">{displayValue(row, "work_order_number")} · {displayValue(row, "title")}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-200">Due {formatDate(row.due_date)} · Scheduled {formatDate(row.scheduled_date)}</p>
                    </div>
                    <Badge>{displayValue(row, "status")}</Badge>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="font-semibold text-slate-200">No active jobs. Create one or connect a source.</p>
          )}
        </DashboardPanel>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <DashboardPanel
          title="Invoices"
          icon={DollarSign}
          action={<Link className="text-sm font-black text-orange-300 hover:text-orange-200" href="/invoices">Open invoices</Link>}
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-[#0c172b] p-3">
              <p className="text-xs font-bold text-slate-300">Unpaid</p>
              <p className="text-2xl font-black text-white">{String(metrics.unpaidInvoices ?? 0)}</p>
            </div>
            <div className="rounded-lg bg-[#0c172b] p-3">
              <p className="text-xs font-bold text-slate-300">Overdue</p>
              <p className="text-2xl font-black text-red-300">{String(metrics.overdueInvoices ?? 0)}</p>
            </div>
            <div className="rounded-lg bg-[#0c172b] p-3">
              <p className="text-xs font-bold text-slate-300">Ready</p>
              <p className="text-2xl font-black text-orange-300">{String(metrics.readyToInvoice ?? 0)}</p>
            </div>
          </div>
          <div className="grid gap-3">
            {invoiceAttention.slice(0, 4).map((row) => (
              <Link className="flex items-center justify-between rounded-lg border border-[#2a4063] bg-[#0c172b] p-3 hover:border-orange-400" href={`/invoices/${String(row.id)}`} key={String(row.id)}>
                <span className="font-black text-white">{displayValue(row, "invoice_number")}</span>
                <span className="text-sm font-bold text-orange-200">{money(row.balance_due)}</span>
              </Link>
            ))}
          </div>
        </DashboardPanel>

        <DashboardPanel title="What to do next" icon={BriefcaseBusiness}>
          <div className="grid gap-3">
            {sources.every((source) => source.connected) ? (
              <Link className="app-row rounded-lg border border-[#2a4063] bg-[#0c172b] p-4 hover:border-orange-400" href="/job-intake">
                <p className="font-black text-white">1. Sources are live — new jobs wait for review</p>
                <p className="mt-1 text-sm font-semibold text-slate-200">
                  mHelpDesk, Affiliate Connect, and Gmail work orders are matched to a contractor and held until you approve the dispatch.
                </p>
              </Link>
            ) : (
              <Link className="app-row rounded-lg border border-[#2a4063] bg-[#0c172b] p-4 hover:border-orange-400" href="/job-sources">
                <p className="font-black text-white">1. Sign in with Gmail or log in to a portal</p>
                <p className="mt-1 text-sm font-semibold text-slate-200">One login. Live mHelpDesk, Affiliate Connect, and Gmail work orders import here — not sample jobs.</p>
              </Link>
            )}
            <Link className="app-row rounded-lg border border-[#2a4063] bg-[#0c172b] p-4 hover:border-orange-400" href="/job-intake">
              <p className="font-black text-white">2. Review the dispatch, then send it</p>
              <p className="mt-1 text-sm font-semibold text-slate-200">Confirm the contractor, customer permission, selected details, and the lower subcontractor limit. Approve the draft, then send.</p>
            </Link>
            <Link className="app-row rounded-lg border border-[#2a4063] bg-[#0c172b] p-4 hover:border-orange-400" href="/jobs">
              <p className="font-black text-white">3. Run it from Jobs</p>
              <p className="mt-1 text-sm font-semibold text-slate-200">Schedule, assign a sub, invoice, and close it here.</p>
            </Link>
          </div>
        </DashboardPanel>
      </section>
    </div>
  );
}
