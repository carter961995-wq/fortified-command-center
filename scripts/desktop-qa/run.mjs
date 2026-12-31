import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { _electron as electron } from "playwright-core";

const executablePath = process.argv[2];
assert(executablePath, "Pass the installed Command Center executable.");
const profile = await mkdtemp(
  path.join(os.tmpdir(), "fortified-release-test-"),
);
const ids = Object.fromEntries(
  ["client", "site", "crew", "job", "completed", "invoice", "quote"].map(
    (key) => [key, randomUUID()],
  ),
);
const today = new Date().toISOString().slice(0, 10);
const job = {
  id: ids.job,
  customer_id: ids.client,
  location_id: ids.site,
  work_order_number: "QA-OPEN",
  title: "Test gate repair",
  status: "New",
  source: "AGM",
  priority: "urgent",
};
const pack = {
  format: "fortified-operations-v1",
  entries: [],
  tables: {
    customers: [
      {
        id: ids.client,
        company_name: "Acceptance client",
        status: "active",
        customer_type: "commercial",
      },
    ],
    locations: [
      {
        id: ids.site,
        customer_id: ids.client,
        location_name: "Test site",
        state: "LA",
      },
    ],
    subcontractors: [
      { id: ids.crew, company_name: "Acceptance crew", status: "active", trades: ["gate", "welding"] },
    ],
    work_orders: [
      job,
      {
        ...job,
        id: ids.completed,
        work_order_number: "QA-DONE",
        title: "Completed test gate",
        status: "Completed by Sub",
      },
    ],
    invoices: [
      {
        id: ids.invoice,
        invoice_number: "QA-INV",
        work_order_id: ids.completed,
        customer_id: ids.client,
        location_id: ids.site,
        invoice_date: today,
        total_amount: 100,
        amount_paid: 10,
        opening_applied: 10,
        balance_due: 90,
        status: "partially_paid",
      },
    ],
    quotes: [
      {
        id: ids.quote,
        quote_number: "QA-QUOTE",
        work_order_id: ids.job,
        customer_id: ids.client,
        location_id: ids.site,
        total_amount: 150,
        status: "draft",
      },
    ],
  },
};
let app;
async function launch() {
  app = await electron.launch({
    executablePath,
    args: ["--user-data-dir=" + profile],
    timeout: 150000,
  });
  const actualProfile = await app.evaluate(({ app }) =>
    app.getPath("userData"),
  );
  assert.equal(
    await realpath(actualProfile),
    await realpath(profile),
    "Use only the isolated test profile",
  );
  const page = await app.firstWindow({ timeout: 150000 });
  page.setDefaultTimeout(30000);
  await page.waitForURL(/127\.0\.0\.1:\d+\/dashboard/, { timeout: 150000 });
  await page
    .getByRole("heading", { name: "Fortified Command Center", exact: true })
    .waitFor();
  return page;
}
async function waitForServerExit(url) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(1000) });
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Closing the desktop app left its server running.");
}
async function visit(page, route) {
  await page.goto(new URL(route, page.url()).href);
  await page.locator("h1").first().waitFor();
}
async function tab(page, label) {
  await page
    .getByRole("navigation", { name: "Operations views" })
    .getByRole("link", { name: label, exact: true })
    .click();
}
async function saveDialog(page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save record" }).click();
  await dialog.waitFor({ state: "hidden" });
}
try {
  const page = await launch();
  console.log("Installed application reached dashboard.");
  const osSecureStorage = await app.evaluate(({safeStorage}) => {
    if(!safeStorage.isEncryptionAvailable()) return false;
    const synthetic = "sk-synthetic-qa-only-123456";
    return safeStorage.decryptString(safeStorage.encryptString(synthetic)) === synthetic;
  });
  assert.ok(osSecureStorage, "Windows OS secure storage must round-trip an isolated synthetic value");
  const [aiWindow] = await Promise.all([
    app.waitForEvent("window"),
    app.evaluate(({Menu}) => Menu.getApplicationMenu().items.find(i=>i.label==="Fortified").submenu.items[0].click()),
  ]);
  await aiWindow.getByRole("heading",{name:"Connect Fence Freddy"}).waitFor();
  await aiWindow.locator("#key").fill("invalid-synthetic-key");
  await aiWindow.getByRole("button",{name:"Save and restart app"}).click();
  await aiWindow.getByRole("alert").filter({hasText:"Check your key"}).waitFor();
  await aiWindow.close();
  console.log("Native secure AI setup window and invalid-key guard passed. No live API call.");
  await visit(page, "/fence-freddy");
  await page.getByRole("heading", { name: "Fence Freddy", exact: true }).waitFor();
  await page.getByText("Live AI is off", {exact:true}).waitFor();
  await page.getByText("gpt-6.3-astra", {exact:false}).first().waitFor();
  await page.getByRole("button",{name:/Check a takeoff/}).click();
  assert.match(await page.getByLabel("Ask Fence Freddy",{exact:true}).inputValue(), /takeoff/i);
  assert.ok(await page.getByRole("button",{name:"Send",exact:true}).isDisabled());
  await page.getByRole("button",{name:"New chat",exact:true}).click();
  assert.equal(await page.getByLabel("Ask Fence Freddy",{exact:true}).inputValue(), "");
  console.log("Fence Freddy opens, loads local status and starts a new chat without paid requests.");
  await page
    .getByRole("link", { name: "National Operations", exact: true })
    .last()
    .click();
  const upload = page.locator("input[type=file]");
  const file = {
    name: "acceptance.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pack)),
  };
  await upload.setInputFiles(file);
  await page
    .getByRole("status")
    .filter({ hasText: "7 new core records added" })
    .waitFor();
  await page.getByText("$90.00", { exact: true }).first().waitFor();
  await upload.setInputFiles(file);
  await page
    .getByRole("status")
    .filter({ hasText: "0 new core records added" })
    .waitFor();
  console.log("Private import, receivables and duplicate protection passed.");
  await tab(page,"Daily desk");
  await page.getByText("QA-QUOTE · Acceptance client",{exact:true}).waitFor();
  await page.getByText("Verify completion and billing",{exact:true}).waitFor();
  await page.getByText("Suggested follow-up draft (not sent)",{exact:true}).first().waitFor();
  await page.getByRole("button",{name:/Quotes \(1\)/}).click();
  await page.getByText("Review existing quote draft",{exact:true}).waitFor();
  console.log("Daily operations desk prioritizes live imported data and existing drafts.");

  await tab(page, "Waiting / blocked");
  await page.getByRole("link", { name: "QA-OPEN", exact: true }).waitFor();
  await tab(page, "Dispatches");
  await page.getByRole("combobox", { name: /^State/ }).selectOption("LA");
  await page
    .getByRole("combobox", { name: /^Priority/ })
    .selectOption("urgent");
  await page.getByRole("link", { name: "QA-OPEN", exact: true }).click();
  const jobForm = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Save Work Order" }) });
  const byTrade = jobForm.getByRole("combobox", { name: "Contractor trade", exact: true });
  await byTrade.selectOption({ label: "Gates & operators" });
  await jobForm.locator("[name=subcontractor_id]").selectOption(ids.crew);
  await byTrade.selectOption({ label: "Welding & fabrication" });
  assert.equal(await jobForm.locator("[name=subcontractor_id]").inputValue(), ids.crew);
  await jobForm.locator("[name=scheduled_date]").fill(today);
  await jobForm.locator("[name=scope_summary]").fill("Inspect the test gate.");
  const [saved] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().includes("/work-orders/"),
    ),
    jobForm.getByRole("button", { name: "Save Work Order" }).click(),
  ]);
  assert.ok(saved.status() < 400, "Work order save must succeed");
  await visit(page, "/operations?view=commitments");
  await page.getByRole("link", { name: "QA-OPEN", exact: true }).waitFor();
  await tab(page, "Dispatches");
  await page
    .locator("tr")
    .filter({ hasText: "QA-OPEN" })
    .getByText("Acceptance crew")
    .waitFor();

  await tab(page, "Closeout");
  await page.getByRole("link", { name: "QA-DONE", exact: true }).click();
  await page
    .locator("select")
    .filter({ has: page.getByRole("option", { name: "after", exact: true }) })
    .selectOption("after");
  await page
    .getByPlaceholder("Caption or note")
    .fill("Acceptance completion photo");
  await page.locator("input[type=file]").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9WQAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const photo = page.getByRole("link", { name: /Acceptance completion photo/ });
  await photo.waitFor();
  const stored = await page.request.get(
    new URL(await photo.getAttribute("href"), page.url()).href,
  );
  assert.equal(stored.status(), 200);
  await visit(page, "/operations?view=closeout");
  await page.getByText("No matching records.").first().waitFor();
  assert.equal(
    await page.getByRole("link", { name: "QA-DONE", exact: true }).count(),
    0,
  );
  console.log("Assignment, deadlines, file upload and closeout passed.");

  await tab(page, "Compliance");
  await page.getByRole("button", { name: "Add document" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Document type").fill("Acceptance COI");
  await dialog
    .getByLabel("Contractor", { exact: true })
    .fill("Acceptance crew");
  await dialog.getByLabel("Expiration date").fill("2020-01-01");
  await saveDialog(page);
  await page
    .locator("tr")
    .filter({ hasText: "Acceptance COI" })
    .getByText("Expired")
    .waitFor();

  await tab(page, "Estimating");
  for (const [group, amount] of [
    ["Standard rates", "75"],
    ["Job-specific exceptions", "55"],
  ]) {
    const section = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: group, exact: true }) });
    await section.getByRole("button", { name: "Add rate" }).click();
    const editor = page.getByRole("dialog");
    await editor.getByLabel("Item and unit").fill("Acceptance rate per visit");
    await editor.getByLabel("Amount (USD)", { exact: true }).fill(amount);
    if (group === "Job-specific exceptions")
      await editor.getByLabel("Customer work order or job").fill("QA-OPEN");
    await saveDialog(page);
    await section.getByText("$" + amount + ".00", { exact: true }).waitFor();
  }
  await page.getByRole("link", { name: "QA-QUOTE" }).click();
  await page.getByRole("heading", { name: "Edit Quote" }).waitFor();
  await visit(page, "/operations?view=invoicing");
  await page.getByRole("link", { name: "QA-INV" }).click();
  const pdf = await page.request.get(
    new URL(
      await page.getByRole("link", { name: "Open PDF" }).getAttribute("href"),
      page.url(),
    ).href,
  );
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");
  const pay = page.locator("form").filter({
    has: page.getByRole("button", { name: "Record payment", exact: true }),
  });
  await pay.locator("[name=amount]").fill("25");
  await pay.locator("[name=reference_number]").fill("TEST-REMIT");
  await pay
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await page.getByRole("cell", { name: "TEST-REMIT", exact: true }).waitFor();
  await visit(page, "/operations?view=invoicing");
  const invoice = page.locator("tr").filter({ hasText: "QA-INV" });
  await invoice.getByText("$65.00", { exact: true }).waitFor();
  await invoice.getByText("$35.00", { exact: true }).waitFor();

  await tab(page, "Deposits");
  await page.getByRole("button", { name: "Add deposit" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Bank or advice reference").fill("TEST-REMIT");
  await dialog.getByLabel("Client or scope").fill("Acceptance client");
  await dialog.getByLabel("Amount (USD)", { exact: true }).fill("25");
  await dialog
    .getByLabel("Source or evidence reference")
    .fill("Acceptance statement");
  await dialog
    .getByRole("combobox", { name: /^Status/ })
    .selectOption("Bank cleared");
  await saveDialog(page);
  await page.locator("summary").filter({ hasText: "0 allocations" }).click();
  await page.getByRole("button", { name: "Match invoice" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Invoice reference").fill("QA-INV");
  await dialog.getByLabel("Amount (USD)", { exact: true }).fill("25");
  await saveDialog(page);
  await page
    .locator("tr")
    .filter({ hasText: "TEST-REMIT" })
    .getByText("$0.00", { exact: true })
    .waitFor();

  await tab(page, "Overview");
  const metrics = page.locator(".ops-metric");
  await metrics
    .filter({ hasText: "Bank-cleared collections" })
    .getByText("$25.00", { exact: true })
    .waitFor();
  await metrics
    .filter({ hasText: "Tracked invoice balance" })
    .getByText("$65.00", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Add report" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Report name").fill("Acceptance YTD sales report");
  await dialog.getByLabel("Amount (USD)", { exact: true }).fill("100");
  await dialog
    .getByLabel("Source or evidence reference")
    .fill("Acceptance accounting report");
  await saveDialog(page);
  await metrics
    .filter({ hasText: "YTD revenue" })
    .getByText("$100.00", { exact: true })
    .waitFor();
  await tab(page, "Weekly reviews");
  await page.getByRole("button", { name: "Add review" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Review topic")
    .fill("Acceptance weekly review");
  await saveDialog(page);
  await page
    .getByRole("button", { name: "Acceptance weekly review" })
    .waitFor();
  console.log(
    "Compliance, estimate, PDF, payment, deposit allocation and review passed.",
  );
  await visit(page, "/dashboard");
  await page.locator("header").getByRole("link",{name:"Subcontractor Map",exact:true}).click();
  await page.getByRole("link",{name:"Contractor directory"}).click();
  await page
    .getByRole("link", { name: "New Subcontractor", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Company name", { exact: true })
    .fill("Acceptance profile company");
  await page.getByLabel("Owner name", { exact: true }).fill("Test contact");
  await page.locator("[name=city]").fill("Alexandria");
  await page.locator("[name=state]").fill("LA");
  await page
    .getByRole("button", { name: "Create Subcontractor", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Acceptance profile company", exact: true })
    .waitFor();
  const contractorPath = new URL(page.url()).pathname;
  await page
    .getByText("Edit subcontractor information", { exact: true })
    .click();
  await page.getByLabel("Phone", { exact: true }).fill("555-0100");
  await page
    .getByRole("button", { name: "Save Subcontractor", exact: true })
    .click();
  await page.getByText("Contact, coverage and rates",{exact:true}).click();
  await page.getByText("555-0100", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Add document", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Document type").fill("Acceptance tax file");
  await dialog
    .locator("input[type=file]")
    .setInputFiles({
      name: "fixture.pdf",
      mimeType: "application/pdf",
      buffer: await pdf.body(),
    });
  await saveDialog(page);
  const fileLink = page.getByRole("link", { name: "Open Acceptance tax file" });
  await fileLink.waitFor();
  const filePath = await fileLink.getAttribute("href");
  const uploaded = await page.request.get(new URL(filePath, page.url()).href);
  assert.equal(uploaded.status(), 200);
  assert.deepEqual(await uploaded.body(), await pdf.body());
  await visit(page, "/company-documents");
  assert.equal(
    await page.getByRole("link", { name: "Open Acceptance tax file" }).count(),
    0,
  );
  await visit(page, "/subcontractors");
  const directoryTrade = page.getByLabel("Filter contractors by trade");
  await directoryTrade.selectOption({ label: "Gates & operators" });
  await page.waitForURL(url => url.searchParams.get("trade") === "Gates & operators");
  await page.getByRole("link", { name: "Acceptance crew", exact: true }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Acceptance profile company", exact: true }).count(), 0);
  await directoryTrade.selectOption({ label: "All trades" });
  await page.waitForURL(url => !url.searchParams.get("trade"));
  await page
    .getByRole("link", { name: "Acceptance profile company", exact: true })
    .click();
  await page.waitForURL(url => url.pathname === contractorPath);
  console.log(
    "Created and edited a subcontractor, verified PDF contents and company-folder separation.",
  );
  const healthUrl = new URL("/api/health", page.url());
  await app.close();
  app = undefined;
  await waitForServerExit(healthUrl);
  const restarted = await launch();
  await visit(restarted, contractorPath);
  await restarted
    .getByRole("link", { name: "Open Acceptance tax file" })
    .waitFor();
  await restarted.getByText("Contact, coverage and rates",{exact:true}).click();
  await restarted.getByText("555-0100", { exact: true }).first().waitFor();
  await visit(restarted, "/operations?view=reviews");
  await restarted
    .getByRole("button", { name: "Acceptance weekly review" })
    .waitFor();
  await visit(restarted, "/operations?view=invoicing");
  await restarted
    .locator("tr")
    .filter({ hasText: "QA-INV" })
    .getByText("$65.00", { exact: true })
    .waitFor();
  console.log(
    "Cold restart retained the weekly review and matched invoice balance.",
  );
} catch (error) {
  console.error(
    await readFile(path.join(profile, "desktop-server.log"), "utf8")
      .then((s) => s.slice(-2500))
      .catch(() => "Desktop log unavailable."),
  );
  const window = app?.windows().at(-1);
  if (window)
    console.error(
      await window
        .locator("body")
        .innerText({ timeout: 2500 })
        .then((t) => t.slice(-3600))
        .catch(() => "Window unavailable."),
    );
  throw error;
} finally {
  await app?.close().catch(() => {});
  await rm(profile, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 500,
  }).catch(() => {});
}
