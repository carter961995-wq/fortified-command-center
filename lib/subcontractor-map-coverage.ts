export type CoveragePoint = { lat: number; lng: number; hasRecordedCoordinates: boolean };
export type CrewCoverage = CoveragePoint & {
  state: string;
  serviceStates: readonly string[];
  serviceRadius: number | null;
  status: string;
};
export type JobCoverage = CoveragePoint & { state: string };

export function hasRecordedMapCoordinates(lat: unknown, lng: unknown): boolean {
  const numeric = (value: unknown): value is number | string =>
    typeof value === "number" || (typeof value === "string" && value.trim() !== "");
  if (!numeric(lat) || !numeric(lng)) return false;
  const x = Number(lat);
  const y = Number(lng);
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 90 && Math.abs(y) <= 180 && (x !== 0 || y !== 0);
}

export function recordedServiceRadius(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const radius = Number(value);
  return Number.isFinite(radius) && radius > 0 ? radius : null;
}

export function isActiveMapCrew(status: string): boolean {
  return status.trim().toLowerCase() === "active";
}

export function coverageMatch(crew: CrewCoverage, job: JobCoverage): "listed-state" | "same-state-radius" | null {
  const state = job.state.trim().toUpperCase();
  if (!state || !isActiveMapCrew(crew.status)) return null;
  if (crew.serviceStates.some((entry) => entry.trim().toUpperCase() === state)) return "listed-state";

  if (crew.state.trim().toUpperCase() !== state || crew.serviceRadius === null ||
      !crew.hasRecordedCoordinates || !job.hasRecordedCoordinates) return null;
  const rad = Math.PI / 180;
  const dLat = (job.lat - crew.lat) * rad;
  const dLng = (job.lng - crew.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(crew.lat * rad) * Math.cos(job.lat * rad) * Math.sin(dLng / 2) ** 2;
  const miles = 2 * 3958.8 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
  return miles <= crew.serviceRadius ? "same-state-radius" : null;
}

export { matchesTradeFilter } from "./contractor-trades.ts";

// Map previews never supply coordinates or radius values to dispatch matching.
type PreviewPin = {
  historicalState?: string;
  locationKind: "exact" | "city" | "state" | "service" | "market";
  serviceRadius: number | null;
  serviceStates: readonly string[];
};

export function coveragePreview(pin: PreviewPin) {
  const radius = recordedServiceRadius(pin.serviceRadius);
  const drawable = radius !== null && (pin.locationKind === "exact" || pin.locationKind === "city");
  const states = [...new Set(pin.serviceStates)].join(", ");
  const radiusText = radius === null ? "" : drawable
    ? `${radius} mi radius${pin.locationKind === "city" ? " · Approximate center" : ""}`
    : `${radius} mi listed · Center needed`;
  const description = [radiusText, states && `Listed service states · ${states}`].filter(Boolean).join(" · ");
  const historical = pin.historicalState && `Previously confirmed statewide · ${pin.historicalState} · Reconfirm`;
  return { radius: drawable ? radius : null, description: description || historical || "Coverage unconfirmed" };
}

type Point = { x: number; y: number };

// Offset only the visual targets in screen pixels. Keep the real anchors for
// coverage, leader lines and distances, even when many crews share one address.
export function spreadPinTargets(points: Point[], jobs: Point[], viewport?: Point) {
  const spacing = 32;
  // Center the bounds on the same projected extent as fitBounds. Do not
  // recalculate relative to the visible screen on pan or pins would drift.
  const all = points.concat(jobs);
  const xs = all.map(p => p.x);
  const ys = all.map(p => p.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const halfW = (viewport?.x ?? 0) / 2;
  const halfH = (viewport?.y ?? 0) / 2;
  const fits = viewport && all.every(p => Math.abs(p.x - midX) < halfW - 18 && Math.abs(p.y - midY) < halfH - 34);
  const offscreen = (x: number, y: number) =>
    Math.abs(x - midX) > halfW - 18 || y < midY - halfH + 34 || y > midY + halfH - 26 ||
    (x < midX - halfW + 61 && y < midY - halfH + 112);
  const occupied: Point[] = [];
  const offsets: Point[] = [{ x: 0, y: 0 }];
  function addRing(ring: number) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) offsets.push({ x: i * spacing, y: j * spacing });
      }
    }
    offsets.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  }
  let rings = 0;
  return points.map((point) => {
    let constrained = fits;
    for (;;) {
      for (const delta of offsets) {
        const x = point.x + delta.x;
        const y = point.y + delta.y;
        if (constrained && offscreen(x, y)) continue;
        if (occupied.some((p) => Math.abs(p.x - x) < spacing && Math.abs(p.y - y) < spacing)) continue;
        if (jobs.some((p) => Math.abs(p.x - x) < 24 && p.y > y - 40 && p.y < y + 10)) continue;
        occupied.push({ x, y });
        return { x, y };
      }
      // On an overcrowded screen preserve every target, reachable by panning.
      if (constrained && rings >= 8) constrained = false;
      else addRing(++rings);
    }
  });
}
