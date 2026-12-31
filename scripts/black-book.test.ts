import test from "node:test";
import assert from "node:assert/strict";
import { bookSchema,mergeDirectory } from "../lib/black-book.ts";
const id=crypto.randomUUID();
function sample(){
  return {format:"fortified-black-book-v1",updated:"2026-12-31",
    sections:[{title:"Contractors",columns:["Company","Contact","Trades"],rows:[["Sample","Desk","Electrical"]]}],
    pack:{format:"fortified-operations-v1",entries:[],tables:{customers:[],locations:[],work_orders:[],invoices:[],quotes:[],
      subcontractors:[{id,company_name:"Sample",status:"inactive",trades:["Electrical"]}]}}};
}
test("Black Book import is repeatable and cannot activate a contact",()=>{
  const book=bookSchema.parse(sample());
  const first=mergeDirectory({},book);
  assert.equal(first.added,1);
  assert.equal(first.tables.subcontractors[0].status,"inactive");
  const again=mergeDirectory(first.tables,book);
  assert.equal(again.added,0);
  assert.deepEqual(first.tables,again.tables);
  const bad=sample();bad.pack.tables.subcontractors[0].status="active";
  assert.equal(bookSchema.safeParse(bad).success,false);
});
test("Black Book keeps local edits and applies explicit holds",()=>{
  const local={subcontractors:[{id,company_name:"Sample",notes:"original",status:"active"}]};
  const book=bookSchema.parse(sample());
  assert.equal(mergeDirectory(local,book).tables.subcontractors[0].status,"active");
  book.pack.tables.subcontractors[0].status="blocked";
  const result=mergeDirectory(local,book);
  assert.equal(result.holds,1);
  assert.equal(result.tables.subcontractors[0].status,"blocked");
  assert.equal(result.tables.subcontractors[0].notes,"original");
  assert.equal(local.subcontractors[0].status,"active");
  assert.equal(mergeDirectory(result.tables,bookSchema.parse(sample())).tables.subcontractors[0].status,"blocked");
});
test("rejects duplicate directory sections and unrelated operations",()=>{
  const bad=sample(); bad.sections.push(bad.sections[0]);
  assert.equal(bookSchema.safeParse(bad).success,false);
  const other=sample();Object.assign(other.pack.tables,{customers:[{id,company_name:"Sample",customer_type:"commercial",status:"active"}]});
  assert.equal(bookSchema.safeParse(other).success,false);
});
