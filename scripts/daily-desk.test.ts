import test from "node:test";
import assert from "node:assert/strict";
import {dailyDesk,type DeskIntake,type DeskJob,type DeskFinancial} from "../lib/daily-desk.ts";
import type {Entry} from "../lib/operations.ts";
const job:DeskJob={id:"j1",order:"WO21",title:"Example fence",client:"Customer",state:"LA",crew:"",status:"Ready to Invoice",date:"2026-12-01",due:"2026-12-02",requested:"2026-12-01",trade:"Fencing",priority:"normal",completed:true,after:true,issued:false};
const invoice:DeskFinancial={id:"inv1",number:"INV-1",client:"Customer",jobId:"j1",status:"draft",total:100,balance:100,due:"2026-12-02"};
const r:DeskIntake={id:"i1",status:"new",category:"work_order",receivedAt:"2026-12-02T12:00:00Z",parsed:{workOrderNumber:"WO22",priority:"emergency",tradeType:"Fencing"},dispatch:{status:"needs_contractor",updatedAt:"2026-12-02T12:00:00Z"}};
test("daily desk prioritizes emergency and links exact intake and quote/contractor records",()=>{
 const work={...job,status:"Quote Needed",completed:false,after:false};
 const queue=dailyDesk([r],[work],[],[],[],"2026-12-03");
 assert.equal(queue[0].href,"/job-intake?id=i1");
 assert.equal(queue[0].secondary?.href,"/subcontractor-map?trade=Fencing");
 assert.ok(queue.some(a=>a.secondary?.href==="/quotes/new?workOrder=j1"));
});
test("existing draft or issued invoices suppress new invoice candidates and do not imply payment",()=>{
 const rows=dailyDesk([], [job], [], [invoice], [],"2026-12-03");
 assert.equal(rows.length,1);
 assert.equal(rows[0].label,"Review existing invoice draft");
 assert.ok(!rows.some(a=>a.href.includes("/new")||a.secondary?.href.includes("/new")));
 assert.equal(dailyDesk([], [job], [], [{...invoice,status:"sent"}], [],"2026-12-03")[0].label,"Reconcile overdue invoice");
});
test("known no charge is not a missing invoice, no photo means no prepare link",()=>{
 const noCharge={kind:"closeout",scope:"Customer",order:"WO21",status:"No charge"} as Entry;
 assert.equal(dailyDesk([], [job], [], [], [noCharge],"2026-12-03").length,0);
 const queue=dailyDesk([], [{...job,after:false}], [], [], [],"2026-12-03");
 assert.equal(queue.length,1);
 assert.match(queue[0].detail,/photos/);
 assert.equal(queue[0].secondary,undefined);
});
test("sent uncertain and withdrawn instructions never become duplicate dispatches",()=>{
 const uncertain={...r,dispatch:{status:"send_uncertain" as const,updatedAt:"2026-12-02T12:00:00Z"}};
 assert.equal(dailyDesk([uncertain],[],[],[],[],"2026-12-03")[0].label,"Resolve dispatch hold");
 assert.equal(dailyDesk([{...r,dispatch:{status:"withdrawn",updatedAt:"2026-12-02T12:00:00Z"}}],[],[],[],[],"2026-12-03").length,0);
});
