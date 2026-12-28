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

import { coveragePreview, spreadPinTargets } from "../lib/subcontractor-map-coverage.ts";

test("a hover bubble uses documented mileage and never centers it on a state or inquiry", () => {
  const data = { serviceRadius: 52, serviceStates: ["LA", "TX", "TX"] };
  assert.equal(coveragePreview({ ...data, locationKind: "exact" }).radius, 52);
  assert.match(coveragePreview({ ...data, locationKind: "city" }).description, /Approximate center/);
  for (const locationKind of ["state", "service", "market"] as const) {
    const preview = coveragePreview({ ...data, locationKind });
    assert.equal(preview.radius, null);
    assert.match(preview.description, /Center needed.*LA, TX$/);
  }
  assert.deepEqual(coveragePreview({ locationKind: "city", serviceRadius: null, serviceStates: [] }),
    { radius: null, description: "Coverage unconfirmed" });
});

test("co-located pins fan out without moving their coverage center or covering an open job", () => {
  const center = { x: 200, y: 150 };
  const points = Array(30).fill(center).concat({ x: 203, y: 145 });
  const positions = spreadPinTargets(points, [center]);
  assert.equal(positions.length, 31);
  assert.deepEqual(center, { x: 200, y: 150 });
  for (const [i, pos] of positions.entries()) {
    assert.notDeepEqual(pos, center);
    assert.ok(positions.slice(0, i).every(p => Math.abs(p.x - pos.x) >= 32 || Math.abs(p.y - pos.y) >= 32));
  }
  assert.deepEqual(spreadPinTargets([center], []), [center]);
});

test("multiline import service labels remain filterable without treating an inquiry as approval", () => {
  assert.deepEqual(directoryProfile({ notes: "Inquiry\nCity, ST · Requested job location only\nExterior fire watch\nNotes" }),
    { trades: ["Fire watch"], hint: "Verify scope" });
  assert.deepEqual(directoryProfile({ notes: "Inquiry\nCity, ST\nAsk about fire watch" }).trades, []);
});

test("a dense group of pins stays within a narrow initial view when there is room", () => {
  const center = { x: 139, y: 280 };
  const points = Array(65).fill(center);
  const layout = spreadPinTargets(points, [], { x: 278, y: 560 });
  assert.equal(new Set(layout.map(point => JSON.stringify(point))).size, points.length);
  assert.ok(layout.every(p => p.x >= 18 && p.x <= 260 && p.y >= 34 && p.y <= 534));
  assert.equal(spreadPinTargets(points, [], { x: 90, y: 90 }).length, points.length);
});
