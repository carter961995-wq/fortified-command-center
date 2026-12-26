import assert from "node:assert/strict";
import test from "node:test";
import { coverageMatch, hasRecordedMapCoordinates, matchesTradeFilter, recordedServiceRadius } from "../lib/subcontractor-map-coverage.ts";

const job = { state: "LA", lat: 31.3, lng: -92.4, hasRecordedCoordinates: true };
const crew = { state: "LA", lat: 31.31, lng: -92.41, hasRecordedCoordinates: true, status: "active", serviceStates: [] as string[], serviceRadius: 10 };

test("listed service state does not need an invented radius or base state", () => {
  assert.equal(coverageMatch({ ...crew, state: "MS", serviceStates: [" la "], serviceRadius: null, hasRecordedCoordinates: false }, job), "listed-state");
  assert.equal(coverageMatch({ ...crew, state: "LA", serviceRadius: null }, job), null);
});

test("radius matches use recorded coordinates, same state and recorded distances", () => {
  assert.equal(coverageMatch(crew, job), "same-state-radius");
  assert.equal(coverageMatch({ ...crew, serviceRadius: 0.1 }, job), null);
  assert.equal(coverageMatch({ ...crew, state: "MS" }, job), null);
  assert.equal(coverageMatch({ ...crew, hasRecordedCoordinates: false }, job), null);
  assert.equal(coverageMatch(crew, { ...job, hasRecordedCoordinates: false }), null);
  assert.equal(coverageMatch(crew, { ...job, state: "" }), null);
});

test("blocked, inactive, probation and unknown contractors are never routing candidates", () => {
  for (const status of ["blocked", "inactive", "probation", "unknown", ""]) {
    assert.equal(coverageMatch({ ...crew, status, serviceStates: ["LA"] }, job), null);
  }
});

test("unknown trades are not inferred from a job; explicit filter matches normalized recorded trade", () => {
  assert.equal(matchesTradeFilter([], ""), true);
  assert.equal(matchesTradeFilter([], "fence"), false);
  assert.equal(matchesTradeFilter([" Fence "], "fence"), true);
  assert.equal(matchesTradeFilter(["fence"], "welding"), false);
});

test("only recorded positive radii and plausible numeric coordinate pairs are valid", () => {
  for (const x of [undefined, null, "", " ", 0, -1, Infinity, "none", false]) assert.equal(recordedServiceRadius(x), null);
  assert.equal(recordedServiceRadius("12"), 12);
  assert.equal(hasRecordedMapCoordinates("31.3", "-92.4"), true);
  assert.equal(hasRecordedMapCoordinates(null, -92.4), false);
  assert.equal(hasRecordedMapCoordinates(0, 0), false);
  assert.equal(hasRecordedMapCoordinates(129, -92.4), false);
});

import { contractorDirectory, contractorTrades, directoryProfile, tradeOptions, unspecifiedTrade } from "../lib/contractor-trades.ts";

test("directory trade options normalize saved labels, include custom tags and preserve multiple trades", () => {
  const rows = [{ trades: ["fence", "Fire_Watch"] }, { trades: " FIREWATCH | FENCING,roofing " }, {}];
  assert.deepEqual(tradeOptions(rows), ["Fencing", "Fire watch", "Roofing", unspecifiedTrade]);
  assert.deepEqual(contractorTrades(["gate", "Gate Operators", "welding"]), ["Gates & operators", "Welding & fabrication"]);
  assert.equal(matchesTradeFilter("fence;fire watch", "Fire watch"), true);
  assert.equal(matchesTradeFilter(["gate"], "Gates & operators"), true);
  assert.equal(matchesTradeFilter(["security_grille"], "Security"), false);
  assert.equal(matchesTradeFilter(["chain_link"], "Fencing"), true);
  assert.equal(matchesTradeFilter([""], unspecifiedTrade), true);
  assert.equal(matchesTradeFilter(null, "welding"), false);
});

test("filter the whole directory before pagination, combine search and status, retain options on empty results", () => {
  const rows = Array.from({ length: 121 }, (_, i) => ({
    id: i, name: "Vendor " + i, status: i === 120 ? "inactive" : "active",
    trades: i < 60 ? ["welding"] : ["gate", "fence"],
  }));
  const filters = { trade: "Fencing", status: "active", q: "", page: 2 };
  const page = contractorDirectory(rows, ["name"], filters, 50);
  assert.equal(page.total, 60);
  assert.equal(page.rows.length, 10);
  assert.equal(page.rows[0].id, 110);
  const empty = contractorDirectory(rows, ["name"], { ...filters, q: "VENDOR 120" }, 50);
  assert.equal(empty.total, 0);
  assert.equal(empty.page, 1);
  assert.ok(empty.trades.includes("Welding & fabrication"));
  assert.equal(contractorDirectory(rows, ["name"], { ...filters, q: "VENDOR 120", status: "" }, 50).total, 1);
  assert.equal(contractorDirectory(rows, ["name"], { ...filters, trade: "", status: "" }, 50).total, 121);
});

test("legacy scopes are display-only, preserve holds, and do not infer a trade from unrelated notes", () => {
  const crew = { notes: "Past job · Fence and gate repair · Service on hold · Ask about welding" };
  assert.deepEqual(directoryProfile(crew), { trades: ["Fencing", "Gates & operators"], hint: "Service on hold" });
  assert.equal("trades" in crew, false);
  assert.deepEqual(directoryProfile({ ...crew, trades: ["glass"] }).trades, ["glass"]);
  assert.deepEqual(directoryProfile({ notes: "Ask if the new supplier handles fence work" }).trades, []);
  assert.deepEqual(directoryProfile({ notes: "Office · Fence washing · Unranked · Follow up" }).trades, ["Cleaning & grounds"]);
  assert.deepEqual(directoryProfile({ notes: "Office · Gate repair; mobile welding asked, not confirmed · Lead contacted · Pending" }).trades, ["Gates & operators"]);
});
