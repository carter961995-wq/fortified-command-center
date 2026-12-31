import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { reviewJob, reserveAiRequest, validateModelEvidence, requestOpenAiEvidence } from "../lib/integrations/job-ai-review.ts";
import type { JobIntakeRecord } from "../lib/integrations/job-intake.ts";

const base = {
  id: "sample-a", source: "mhelpdesk", sourceRef: "demo-001",
  status: "new", category: "work_order", subject: "New assignment",
  rawText: "Work Order #: EX-24601\nStore #: 9999\nCustomer: Example Retail\nAddress: 100 Sample Ave\nCity: Model City\nState: AL\nDNE: $2,000\nDescription: Repair broken latch\nTrade: Fencing\nQuote total: $3,350",
  receivedAt: "2026-12-01T00:00:00Z", createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z", notes: "PRIVATE NOTES", photoUrls: [],
  parsed: { workOrderNumber: "EX-24601", storeNumber: "9999", customerName: "Example Retail", address: "100 Sample Ave", city: "Model City", state: "AL", dneAmount: 2000, description: "Repair broken latch", tradeType: "Fencing" },
} satisfies JobIntakeRecord;

async function withTestLedger(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fortified-ai-test-"));
  const old = Object.fromEntries(["FORTIFIED_USER_DATA_DIR", "FORTIFIED_AI_ENABLED", "OPENAI_API_KEY"].map(k => [k, process.env[k]]));
  process.env.FORTIFIED_USER_DATA_DIR = dir;
  try { await fn(dir); }
  finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(dir, { recursive: true, force: true });
  }
}

test("free review uses exact evidence and does not create or mutate records", async () => {
  const before = JSON.stringify(base);
  const other = { ...base, id: "sample-b", rawText: "Work Order #: EX-24602\nStore #: 9999", parsed: { ...base.parsed, workOrderNumber: "EX-24602" } };
  const review = await reviewJob(base, [base, other], { fetcher: async () => { throw Error("never call API"); } });
  assert.equal(review.mode, "local");
  assert.equal(review.rows.find(r => r.field === "dneAmount")?.status, "matches");
  assert.equal(review.rows.find(r => r.field === "dneAmount")?.candidates[0]?.value, "$2,000");
  assert.equal(review.rows.find(r => r.field === "workOrderNumber")?.status, "matches");
  assert.ok(!review.flags.some(f => f.includes("same work-order number")));
  assert.equal(JSON.stringify(base), before);
});

test("same store distinct job vs same work-order number and conflicting caps are flagged", async () => {
  const conflict = { ...base, rawText: base.rawText + "\nPrior message: Work Order #: EX-24603\nNTE: $1,000" };
  const review = await reviewJob(conflict, [base, {...base, id: "sample-b"}]);
  assert.equal(review.rows.find(row => row.field === "workOrderNumber")?.status, "conflict");
  assert.equal(review.rows.find(row => row.field === "dneAmount")?.status, "conflict");
  assert.ok(review.flags.some(f => f.includes("same work-order number")));
});

test("an unlabelled amount is not accepted as customer DNE, hallucinations ignored", () => {
  const source = "Work Order #: EX-24601\nStore #: 9999\nQuote $3,350\nDNE: $2,000";
  const fields = validateModelEvidence({ fields: [
    { field: "dneAmount", value:"$3,350", evidence:"Quote $3,350" },
    { field: "workOrderNumber", value:"9999", evidence:"Store #: 9999" },
    { field: "storeNumber", value:"7777", evidence:"Store #: 7777" },
    { field: "dneAmount", value:"$2,000", evidence:"DNE: $2,000" },
  ] }, source);
  assert.deepEqual(fields, [{ field: "dneAmount", value:"$2,000", evidence:"DNE: $2,000" }]);
});

test("default disabled never makes a live API call", async () => {
  await withTestLedger(async () => {
    delete process.env.FORTIFIED_AI_ENABLED;
    process.env.OPENAI_API_KEY = "dummy-only";
    let calls = 0;
    const review = await reviewJob(base, [], { live: true, fetcher: async () => { calls++; throw Error("unexpected"); } });
    assert.equal(calls, 0);
    assert.equal(review.mode, "local");
    assert.equal(review.apiEnabled, false);
  });
});

test("live extraction sends cleaned source, bounded structured response, and no write actions", async () => {
  await withTestLedger(async () => {
    process.env.FORTIFIED_AI_ENABLED = "true";
    process.env.OPENAI_API_KEY = "dummy-only";
    const record = { ...base, rawText: base.rawText + "\nJob area: east lot\nContact: someone@example.invalid\nPassword: should-not-leave\nhttps://example.invalid/private", from: "source@example.invalid" };
    const review = await reviewJob(record, [], { live: true, fetcher: async (url, init) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model,"gpt-6.3-astra");
      assert.equal(body.reasoning.effort,"low");
      assert.match(body.input[0].content,/Fence Freddy/);
      assert.equal(body.store, false);
      assert.equal(body.max_output_tokens, 1500);
      assert.equal(body.text.format.strict, true);
      const source = body.input[1].content;
      assert.ok(!source.includes("should-not-leave"));
      assert.ok(!source.includes("someone@example.invalid"));
      assert.ok(!source.includes("PRIVATE NOTES"));
      assert.ok(!source.includes("https://"));
      return Response.json({ status: "completed", output: [{ type: "message", content: [{type:"output_text", text: JSON.stringify({fields:[{field:"description",value:"east lot",evidence:"Job area: east lot"}]}) }]}] });
    } });
    assert.equal(review.mode, "openai");
    assert.ok(review.rows.find(row => row.field === "description")?.candidates.some(c => c.value === "east lot"));
    assert.equal(review.rows.find(row => row.field === "description")?.status, "conflict");
    assert.equal(record.parsed.description, "Repair broken latch");
  });
});

test("daily/monthly reservation, concurrent locks, and provider failures do not retry", async () => {
  await withTestLedger(async () => {
    const day = new Date("2026-12-01T12:00:00Z");
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => reserveAiRequest(day)));
    assert.equal(results.filter(r => r.status === "fulfilled").length, 10);
    assert.equal(results.filter(r => r.status === "rejected").length, 2);
    const next = await reserveAiRequest(new Date("2026-12-02T12:00:00Z"));
    assert.deepEqual(next, { day: "2026-12-02", month: "2026-12", daily: 1, monthly: 11 });
    const later = await reserveAiRequest(new Date("2027-01-01T00:00:00Z"));
    assert.equal(later.daily, 1);
    assert.equal(later.monthly, 1);
    process.env.FORTIFIED_AI_ENABLED = "true";
    process.env.OPENAI_API_KEY = "dummy-only";
    let calls = 0;
    await assert.rejects(requestOpenAiEvidence("Example work order", async () => { calls++; return new Response("", {status:429}); }), /No retry/);
    assert.equal(calls, 1);
  });
});

test("invalid ledger fails closed before making an API request", async () => {
  await withTestLedger(async dir => {
    process.env.FORTIFIED_AI_ENABLED = "true";
    process.env.OPENAI_API_KEY = "dummy-only";
    await writeFile(path.join(dir, "openai-review-usage.json"), "invalid");
    let calls = 0;
    const review = await reviewJob(base, [], { live: true, fetcher: async () => { calls++; throw Error("unexpected"); } });
    assert.equal(calls, 0);
    assert.equal(review.mode, "local");
    assert.match(review.notice ?? "", /No retry|no retry/);
  });
});

test("a subcontractor cap does not become the customer limit", async () => {
  const record = { ...base, rawText: "Work Order #: EX-24601\nStore #: 9999\nSubcontractor NTE: $750\nQuote total: $3,350", parsed: { ...base.parsed, dneAmount: 750 } };
  const review = await reviewJob(record, []);
  const cap = review.rows.find(r => r.field === "dneAmount");
  assert.equal(cap?.status, "verify");
  assert.equal(cap?.candidates.length, 0);
  assert.deepEqual(validateModelEvidence({fields:[{field:"dneAmount",value:"$750",evidence:"NTE: $750"}]}, record.rawText), []);
});

test("optional background AI reviews only new source records, persists once and reuses exact-source evidence", async () => {
  const {reviewNewIntake, autoReviewEligible} = await import("../lib/integrations/job-ai-review.ts");
  await withTestLedger(async ()=>{
    const keys=["HOSTNAME","FORTIFIED_AI_AUTO_SINCE","NEXT_PUBLIC_DEMO_MODE","NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY"];
    const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
    try {
      Object.assign(process.env,{HOSTNAME:"127.0.0.1",FORTIFIED_AI_ENABLED:"true",OPENAI_API_KEY:"dummy-only",FORTIFIED_AI_AUTO_SINCE:"2026-12-02T00:00:00Z",NEXT_PUBLIC_DEMO_MODE:"false",NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_ANON_KEY:""});
      const incoming={...base,id:"fresh",createdAt:"2026-12-03T00:00:00Z",receivedAt:"2026-12-03T00:00:00Z"};
      assert.equal(autoReviewEligible(base,process.env.FORTIFIED_AI_AUTO_SINCE!),false);
      assert.equal(autoReviewEligible({...incoming,receivedAt:base.receivedAt},process.env.FORTIFIED_AI_AUTO_SINCE!),false);
      let calls=0;
      const fetcher=async()=>{calls++;return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({fields:[{field:"dneAmount",value:"$2,000",evidence:"DNE: $2,000"}]})}]}]});};
      assert.equal(await reviewNewIntake([base,incoming],fetcher),true);
      assert.equal(await reviewNewIntake([base,incoming],fetcher),false);
      assert.equal(calls,1);
      assert.equal((await reviewJob(incoming,[],{live:true,fetcher})).mode,"openai");
      assert.equal(calls,1);
      assert.equal((await reviewJob({...incoming,rawText:incoming.rawText+"\nChanged"},[],{live:false,fetcher})).mode,"local");
      assert.equal(calls,1);
      process.env.NEXT_PUBLIC_DEMO_MODE="true";
      assert.equal(await reviewNewIntake([{...incoming,id:"other"}],fetcher),false);
      assert.equal(calls,1);
    } finally { for(const [key,value] of Object.entries(prior)) {if(value===undefined) delete process.env[key]; else process.env[key]=value;} }
  });
});

test("Location with a full street address is evidence while a store label alone is not", async () => {
  const address = "100 Example St, Model City, AL 35201";
  const review = await reviewJob({...base,rawText:"Location: Branch 12\nLocation: "+address}, []);
  assert.deepEqual(review.rows.find(row=>row.field==="address")?.candidates.map(c=>c.value), [address]);
});

test("earlier-model evidence is never presented as Freddy or automatically rebilled", async () => {
  await withTestLedger(async dir=>{
    const folder = path.join(dir, "ai-review-cache");
    await mkdir(folder);
    const {createHash} = await import("node:crypto");
    const digest = (s:string)=>createHash("sha256").update(s).digest("hex");
    const file = path.join(folder,digest(base.id)+".json");
    const old = {sourceHash:digest(base.subject+"\n"+base.rawText),attemptedAt:new Date().toISOString(),evidence:[]};
    await writeFile(file,JSON.stringify(old));
    assert.equal((await reviewJob(base,[])).mode,"local");
    assert.deepEqual(JSON.parse(await readFile(file,"utf8")),old);
    await writeFile(file,JSON.stringify({...old,model:"gpt-6.3-astra"}));
    assert.equal((await reviewJob(base,[])).mode,"openai");
  });
});
