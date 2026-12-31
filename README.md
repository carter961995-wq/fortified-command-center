# Fortified Work Order Command Center

Internal admin dashboard for **Fortified Fence & Weld**: commercial fence, gate, welding, security grille, bollard, and facilities maintenance work across multiple states. Built with **Next.js 16**, **TypeScript**, **Tailwind CSS**, **shadcn/ui (Base UI)**, and **Supabase** (PostgreSQL, Auth, Storage, Row Level Security).

## Features (MVP)

- **Authentication**: Supabase email/password; middleware protects app routes; staff access limited to `owner` and `admin` roles in `users_profile`.
- **Dashboard**: Open work orders, billing pipeline counts, MTD revenue / gross profit / margin, recent WOs, scheduled jobs, invoices needing attention.
- **CRUD**: Customers, locations, subcontractors, work orders (status, job costs, photos/documents via storage upload).
- **Quotes & invoices**: Line items, tax, status workflows; create invoice from work order or approved quote.
- **Payments**: Record payments; balances and invoice status recalculated automatically.
- **PDF invoices**: Server-side generation with `@react-pdf/renderer`, uploaded to the `invoices` storage bucket.
- **Maintenance contracts**: Create contracts, generate scheduled visits, link visits to work orders.
- **Reports**: Rolling twelve-month revenue and P&amp;L rollups, open AR, subcontractor scorecard, job costs by sub.
- **Settings**: Placeholders for Stripe and QuickBooks integration.
- **Command Center workspaces**: Planner, leads, grouped Gmail inbox, clients, jobs, measurement tool,
  subcontractor map, website extractor, documents, notepad, fence bible, reports, and dedicated invoicing.
- **Live dispatch monitor**: The app keeps checking the mHelpDesk dashboard, Affiliate Connect, and the Gmail
  inbox. A new or newly assigned work order is parsed, including pictures and files, turned into a Fortified
  branded work order, and assigned or emailed to the predetermined contractor for that job location.
- **Job Intake (Gmail + mHelpDesk + Affiliate Connect)**: Log in once; the app pulls current work orders,
  searches and groups them by project, and files mailbox items into invitation to bid, quoted, approved quotes,
  work orders, and invoices.
- **Automation-ready integrations**: Settings exposes Google Workspace/Gmail, mHelpDesk connection modes,
  Gemini extraction, SMS, and phone-call intake surfaces. Live automation requires real OAuth/API credentials.

## Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com/) project only if you want persistent production-style data

## Download and run locally

For a local demo with seeded in-memory data, no Supabase setup is required:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app runs in **production / live local mode** unless you
set `NEXT_PUBLIC_DEMO_MODE=true`. Sign in with Gmail or log in to mHelpDesk / Affiliate Connect to pull real
work orders. Add Supabase keys if you want shared cloud persistence.

Demo mode includes sample customers, locations, subcontractors, work orders, quotes, invoices, payments,
maintenance contracts, and reports. Changes are stored in memory and reset when the dev server restarts.

## Mac desktop download

The app can also be packaged as a Mac desktop app with Electron. The packaged app starts its own private
local Next.js server and opens the dashboard in a desktop window, so the person using it does not need to
run terminal commands.

To test the desktop shell while developing:

```bash
npm install
npm run desktop:dev
```

To produce a Mac download on a Mac:

```bash
npm install
npm run desktop:dist
```

The Mac `.dmg` and `.zip` files are written to `dist-desktop/`.

You can also build the downloadable Mac files from GitHub by running the **Build Mac desktop app** workflow
manually. Its artifact is named `fortified-command-center-mac`.

### Codemagic Mac download

Use the Codemagic workflow named **Fortified Command Center Mac Download** (not the Web Build workflow).

Codemagic only treats some file types as standalone downloads. A bare `.dmg` is packed into a generic
`*_artifacts.zip`, which is easy to mistake for a broken Mac app. This project therefore publishes:

1. A standalone **`.zip`** containing `Fortified Command Center.app` (preferred Codemagic download)
2. The **`.app`** bundle when Codemagic lists it separately
3. The **`.dmg`** (may appear inside the generic artifacts archive)
4. `HOW_TO_OPEN_MAC_BUILD.txt` with open instructions

**How to open the download on a Mac**

1. Download the standalone `.zip` named like `Fortified Command Center-*-mac-*.zip`
2. Double-click to extract `Fortified Command Center.app`
3. If macOS blocks it (unsigned/unnotarized): Finder → right-click the app → **Open** → **Open**
4. If you only see `*_artifacts.zip`, unzip it first — the `.dmg` / instructions are inside

Add the certificate and Apple notarization values below to the `mac_desktop_signing` environment group
for public downloads. If those values are missing, the workflow falls back to an unsigned build and skips
Gatekeeper verification.

Public downloads should be signed and notarized so macOS Gatekeeper lets people open the app normally. To
enable that in GitHub Actions, add these repository secrets:

| Secret | Purpose |
|--------|---------|
| `MACOS_CERTIFICATE` | Base64-encoded Developer ID Application `.p12` certificate for Electron Builder (`CSC_LINK`) |
| `MACOS_CERTIFICATE_PASSWORD` | Password for the `.p12` certificate (`CSC_KEY_PASSWORD`) |
| `APPLE_ID` | Apple Developer account email for notarization |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for `APPLE_ID` (`APPLE_ID_PASSWORD` is also accepted) |
| `APPLE_TEAM_ID` | Apple Developer Team ID |

Alternatively, notarization can use App Store Connect API credentials with `APPLE_API_KEY`,
`APPLE_API_KEY_ID`, and `APPLE_API_ISSUER` instead of `APPLE_ID` and `APPLE_APP_SPECIFIC_PASSWORD`.
`APPLE_API_ISSUER_ID` is also accepted as an alias for `APPLE_API_ISSUER`.
`APPLE_API_KEY` may be an absolute path to the `.p8` key, the raw `.p8` contents, or the base64-encoded
`.p8` contents.
For local Mac packaging, `.env.local` is loaded before the desktop signing scripts run. You can use either
Electron Builder's `CSC_LINK` / `CSC_KEY_PASSWORD` names or the GitHub secret-style
`MACOS_CERTIFICATE` / `MACOS_CERTIFICATE_PASSWORD` aliases.
Local desktop builds without these secrets still work for development with `npm run desktop:dist:unsigned`,
but macOS may require right-clicking the app and choosing **Open** the first time.

### Codemagic Windows download

Use the Codemagic workflow named **Fortified Command Center Windows Download** (not the Web Build
workflow and not the Mac Download workflow). It runs on a `windows_x2` machine and publishes:

1. A standalone **`.zip`** containing `Install Fortified Command Center.exe` (preferred Codemagic download)
2. The raw **`.exe`** installer when it appears inside Codemagic's generic `*_artifacts.zip`
3. `HOW_TO_OPEN_WINDOWS_BUILD.txt`

Codemagic only treats some file types as standalone downloads. A bare `.exe` is packed into a generic
`*_artifacts.zip`, which is easy to mistake for a broken Windows app. The zip from this workflow is the
installer, not the unpacked Electron folder.

**How to open the download on Windows**

1. Download the standalone `.zip` named like `Fortified Command Center-*-win-x64.zip`
2. Double-click to extract, then double-click **Install Fortified Command Center.exe**
3. Finish the installer, then open **Fortified Command Center** from the Desktop or Start Menu
4. If SmartScreen blocks an unsigned build: **More info → Run anyway**
5. If you only see `*_artifacts.zip`, unzip it first — the installer is inside
6. First launch shows a dark **Starting local server** screen, then the dashboard. Wait up to a
   couple of minutes. If Windows says "Not responding", leave the window open.
7. If a dialog says **Fortified Command Center failed to start**, choose **Retry**. The log is
   `%APPDATA%\\Fortified Command Center\\desktop-server.log`.

This Windows workflow does not require a signing certificate. Add `CSC_LINK` / `CSC_KEY_PASSWORD`
later if you want an Authenticode-signed installer.

To build the Windows package on a Windows PC locally:

```bash
npm install
npm run desktop:dist:win
```

The installer and zip are written to `dist-desktop/`.

## Google Workspace and Gemini connection

Settings includes a one-time **Connect Google** flow. To use it with real Google data:

1. Create a Google Cloud OAuth client.
2. Add the redirect URI shown in Settings.
   - Local dev usually uses `http://localhost:3000/api/integrations/google/callback`.
   - The packaged Mac app uses `http://127.0.0.1:43111/api/integrations/google/callback` by default.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Optional: set `GEMINI_API_KEY` so Workspace sync can extract leads, work orders, contacts, and invoice tasks.

The app requests offline Google access so you sign in once, then it can refresh access for Gmail, Drive
metadata, Calendar, and Contacts sync. Local desktop tokens are stored under the app user-data folder.

## Fortified GPT connection

Settings includes a **Fortified GPT bridge**. Use it to point your existing Custom GPT at this app so it can
transfer customers, job sites, subcontractors, projects, and shop knowledge it already has, then dispatch
work orders against those records.

1. Open **Settings** and copy the schema URL plus API key.
2. In ChatGPT, edit your Fortified GPT → **Configure → Actions → Create**.
3. Import the schema URL. Set authentication to API Key / Bearer and paste the key.
4. Paste the GPT instructions from Settings so the GPT calls `getSnapshot` then `importFortifiedData`.
5. Custom GPT Actions need a public HTTPS URL. For the local/desktop app, put a tunnel in front of it
   (Cloudflare Tunnel or ngrok) and use that origin in the schema URL.

After a successful import, customers show under Clients, jobs show on the board, and crews appear on the
Subcontractor Map.

## Environment variables

For real persisted data, copy `.env.example` to `.env.local` and add Google / Supabase credentials:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_DEMO_MODE` | Optional. `true` turns on seeded demo data. Default is production / live local mode |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key — used in browser and server with user session |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key — **server only**; used for privileged storage uploads (e.g. invoice PDFs) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google Workspace OAuth app credentials for Gmail ingestion |
| `GOOGLE_REDIRECT_URI` | Optional OAuth callback override. Use `http://localhost:3000/api/integrations/google/callback` for local dev or `http://127.0.0.1:43111/api/integrations/google/callback` for the packaged Mac app |
| `GEMINI_API_KEY` | Optional Gemini key for extracting leads, work orders, contacts, and invoice tasks from messages/documents |
| `GEMINI_MODEL` | Optional Gemini model name; defaults to `gemini-1.5-flash` |
| `TWILIO_*` | Optional SMS/phone intake credentials for text/call workflows |
| `FORTIFIED_GPT_API_KEY` | Optional API key for Custom GPT Actions. If unset, Settings generates and stores one in `.fortified-data` |
| `CSC_LINK` / `CSC_KEY_PASSWORD` | Optional Mac desktop signing certificate and password. `MACOS_CERTIFICATE` / `MACOS_CERTIFICATE_PASSWORD` are accepted aliases |
| `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` | Optional Apple ID notarization credentials for signed Mac desktop downloads. `APPLE_ID_PASSWORD` is accepted as a password alias |
| `APPLE_API_KEY` / `APPLE_API_KEY_ID` / `APPLE_API_ISSUER` | Optional App Store Connect API notarization credentials. `APPLE_API_ISSUER_ID` is accepted as an issuer alias |

Never expose the service role key to the client.

## Supabase setup

1. Create a project in the Supabase dashboard.
2. Run SQL migrations (see below) in the SQL editor, or use the Supabase CLI linked to this repo.
3. **Authentication**: Enable Email provider; create your first user under Authentication → Users.
4. **Profiles**: After first login, ensure `users_profile` has `role` set to `owner` or `admin` for that user (the migration seeds triggers for new users defaulting to `admin`; adjust in SQL as needed for your first account).

## Database migrations

SQL lives in `supabase/migrations/`. Apply in order (e.g. copy `20250515000000_initial_schema.sql` into the Supabase SQL editor and execute), or:

```bash
# If using Supabase CLI and linked project
supabase db push
```

The migration defines tables (`customers`, `locations`, `work_orders`, `quotes`, `invoices`, `payments`, `maintenance_contracts`, etc.), RLS policies (staff admin full access for MVP), storage buckets, seed data, and the `work_order_financials` view.

## Local development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without Supabase keys you still get the live Command Center
on this computer. Connect Gmail or a dispatch portal to pull work. With real Supabase keys, unauthenticated
users are sent to `/login`.

## Production build

Desktop Mac/Windows CI builds ship **production / live local mode** (`NEXT_PUBLIC_DEMO_MODE=false`).
The packaged app does not load seeded demo jobs. Connect Gmail or a dispatch portal, or add Supabase
keys, for live shop data.

```bash
npm run build
npm start
```

## What to build next

- **Stripe**: Card/ACH capture and webhook reconciliation (hooks stubbed in Settings).
- **QuickBooks**: Invoice and payment export (stub in Settings).
- **Portals**: Subcontractor and customer portals with tightened RLS (schema is already role-oriented).
- **Dispatcher role**: Route planning and assignment UI.
- **Notifications**: Email/SMS on quote sent, invoice sent, overdue AR.
- **Deeper reports**: Cash basis, job-type profitability, export to CSV.

## License

Private / internal use for Fortified Fence & Weld.

### Dispatch review and delivery

Intake from existing Gmail, mHelpDesk and Affiliate Connect connections does not
email or assign a crew automatically. A matching configured route proposes a
crew; missing or tied routes are held. Same-account notices are associated by
customer and external work-order number. Portal/email records without a verified
account mapping remain separate and held for review if they appear to overlap.

In **Job Intake**, verify the customer limit and permission, enter a separate,
strictly lower subcontractor limit, and write only the crew-facing scope, site
and schedule to share. Approve and send the exact preview. Intake files, source
links, original notes and the customer limit are not attached or carried into
the crew email or PDF. This revision does not support opting source files into
the outbound attachment. Approval/sending require a configured Command Center
installation and signed-in owner; standalone local and demo can preview only.
A send without a confirmed result remains held rather than being retried. This
workflow records delivery without granting access to an internal raw job record;
do not use legacy contractor portal access as a substitute for the reviewed
projection. Live credentials, tenant aliases, and customer-specific rules still
need an owner-led setup.


## Fence Freddy in Command Center (v0.2.8)

Open **Fence Freddy** in the sidebar or choose **Ask Fence Freddy** from **Job Intake** or **Fence Bible**. Start a takeoff check, troubleshoot a gate, review a bid or ask a question. A chat can include a selected job and up to three saved excerpts from Fence Bible, company rules and current estimating rates. Only a matching work order makes a job-specific rate available. Check prices, drawing revisions, measurements, site conditions and safety requirements against primary sources before using the advice.

**Local review (free)** checks work-order and store numbers, customer limits, conflicting fields, duplicate work orders, location, tracker linkage, attachments and proposed crew. Searching saved references is also free. Missing documentation is a prompt to investigate. Freddy cannot change records, approve pricing, dispatch, send messages, make purchases or invoice anyone.

### Connect the desktop app

1. Choose **Fortified → AI Connection…**, enter an OpenAI project API key with access to GPT-6.3 Astra, then **Save and restart app**. The native setup uses operating system encryption. Use **Disable AI and restart** to remove the saved connection. Never paste a key into chat. The GPT Bridge key and ChatGPT login are separate.
2. Check your API project billing and limits. Live requests can use paid API credits. Chat and work-order review share a limit of 10 requests per UTC day and 100 per UTC month per local data directory. These count attempts. Set spending controls with the provider separately.
3. Existing encrypted desktop connections remain available for manual use. Automatic reviews previously enabled for an older model pause on upgrade. To opt in again, save your key with the automatic review box checked. Only new incoming work orders and RFQs are eligible, at most one per monitor cycle. Attempts are marked before calling the API. The app never automatically retries a failed request.
4. In a hosted deployment, configure server-only OPENAI_API_KEY and FORTIFIED_AI_ENABLED=true. Hosted chat requires an authenticated owner and same-origin HTTPS. Local desktop chat requires a loopback server and same-origin requests at 127.0.0.1. Demo mode disables live requests.

### What goes to OpenAI

**Send** uses the Responses API with gpt-6.3-astra, medium reasoning and up to 4,608 output tokens. It includes the question, up to three recent exchanges with the same selections, any checked job text and the selected excerpts. Changes to selections start a separate context. New chat clears the visible conversation and selections. Freddy has no access to other chats, drawing files, live pricing or web search.

**Freddy review (paid)** uses the same model with low reasoning and up to 1,500 output tokens. It checks quoted evidence locally against the current work order. Previously saved automatic reviews are reused only for identical source text and the current model. Local checks remain available if the provider is unavailable.

Each included job uses up to 10,000 cleaned characters of the subject and body. Attachments, internal notes and the sender field are excluded. Redaction of links and credentials is best effort. Share only records appropriate for the API. Both modes request store=false, which does not guarantee zero retention.

Run `npm run test:unit` for synthetic fixture and mocked API tests without paid requests.

## Daily Operations Desk

The Daily Operations Desk in National Operations uses connected intake and recorded work orders, quote records, invoice records and closeout evidence. It prioritizes crew assignments and holds, RFQs, draft estimates, follow-ups, closeout gaps, drafts and recorded overdue balances. Follow-up text is copy-only until you review recipient and correspondence. Existing drafts and issued invoices are surfaced rather than treated as missing; known no-charge closeouts suppress new invoice recommendations. Use the linked work order to prepare a draft with customer and location populated; pricing, due date, scope and evidence need review. The coverage map helps you find contractors already in your network, but it does not guarantee availability or source new businesses from the internet. Job Sources monitor polls approximately every 90 seconds while the server is running (connected sources required); monitor checks do not guarantee source availability.

## Black Book and local browser build (v0.2.9)

Black Book works in local production on 127.0.0.1. Select **Black Book** and use **Import Black Book** for a private `fortified-black-book-v1` export. Confirm the file to refresh the searchable snapshot. Its embedded contractor pack adds missing subcontractors, fills missing trade and location information, and honors dispatch holds. Imports cannot activate crews. Existing operational edits take priority. Backups of changed local files go in the user data directory under `book-backups`. A snapshot is separate from later edits to the live Subcontractors list.

Use **National Operations** for older `fortified-operations-v1` files. Keep all real data outside the repository, release artifacts, issue reports, and CI logs.

For a local browser distribution, run the production build and `npm run desktop:prepare` on Windows x64. In a separate output folder place the standalone build (including hidden .next, node_modules and public) under `app`, an official verified Windows x64 Node.js 24 runtime with license under `runtime`, and both files from `scripts/portable` at the top level. Run **Start Fortified.cmd**. The service binds to the loopback interface and opens the default browser. Press Enter in the launcher to reopen it, or Ctrl+C to stop. The browser edition uses its own persistent per-user records, separate from Electron. The local host does not load Electron's stored API key. Keep private seed files separate from public builds.
