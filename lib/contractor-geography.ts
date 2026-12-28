/*
 * Offline display references. Census Gazetteer Places (2024), selected using
 * Census city population estimates, plus a Cordova, TN neighborhood reference.
 * State anchors and simplified Leaflet boundaries derive from Census 2017
 * cartographic boundaries via us-atlas@3.0.1/states-10m.json.
 *
 * Copyright 2013-2019 Michael Bostock
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */
import geography from "./contractor-geography-data.json";

export const statePolygons = geography.polygons as unknown as Record<string, [number, number][][][]>;
const states = geography.states as unknown as Record<string, [string, number, number]>;
const cities: Record<string, number[]> = geography.cities;
const uniqueCities: Record<string, string> = geography.unique;
const codes = new Map(Object.entries(states).flatMap(([code, [name]]) =>
  [[code, code], [name.toUpperCase(), code]] as const
));

export function usState(value: string) {
  return codes.get(value.trim().toUpperCase()) ?? "";
}

export type ContractorLocation = {
  city: string;
  state: string;
  locationKind: "exact" | "city" | "state" | "service" | "market";
  locationLabel: string;
  lat: number;
  lng: number;
};

function cityKey(city: string) {
  return city.toLowerCase().replace(/\./g, "").replace(/^saint /, "st ").replace(/\s+/g, " ").trim();
}

// Older exports put the market in one delimited field. Never search arbitrary
// notes for a city, or use a requested job site as a crew base or routing input.
export function historicalTerritory(notes: string) {
  const lines = notes.trim().split(/\r?\n/);
  if (!/^(?:exterior fire watch$|fire watch\s*·)/i.test(lines[2]?.trim() ?? "")) return "";
  const firstState = lines[1].match(/^([a-z ]+) \((?:previously )?confirmed statewide\)/i);
  return firstState ? usState(firstState[1]) : "";
}

function listedMarket(notes: string) {
  const lines = notes.trim().split(/\r?\n/);
  const first = lines.length === 1 && notes.includes("·") ? lines[0].split("·")[0] :
    /^(?:exterior fire watch$|fire watch\s*·)/i.test(lines[2]?.trim() ?? "") ? lines[1].split("·")[0] : "";
  const field = first.trim().split(/[;:(]/, 1)[0].trim();
  const stateOnly = usState(field);
  if (stateOnly) return { city: "", state: stateOnly };
  if (lines.length > 2 && field.includes("/") && !field.includes(",")) {
    const city = field.split("/")[0].trim();
    const key = cityKey(city);
    if (Object.hasOwn(uniqueCities, key)) return { city, state: uniqueCities[key] };
  }
  const match = field.match(/^(?:\d+[^,]+,\s*|.*\. Quoted |.*\. (?=.+ was a dispatch\b))?([A-Za-z. '\/-]+?)(?:,\s*| )([A-Z]{2})(?=$|\.| inquiry\b| standby\b| account setup\b| was a dispatch\b)/);
  if (!match || !usState(match[2])) return null;
  const city = match[1].split("/")[0].trim();
  if (!city || city.length > 48) return null;
  return { city, state: match[2] };
}

export function contractorLocation(
  city: string, rawState: string, serviceStates: string[], notes: string,
  point: { lat: number; lng: number } | null
): ContractorLocation | null {
  const state = usState(rawState);
  const locality = [city, state].filter(Boolean).join(", ");
  if (point) return { ...point, city, state, locationKind: "exact",
    locationLabel: locality || "Recorded coordinates" };

  const key = cityKey(city);
  const cityState = state || (!rawState && Object.hasOwn(uniqueCities, key) ? uniqueCities[key] : "");
  const center = cities[key + "," + cityState.toLowerCase()];
  if (center) return { city, state: cityState, lat: center[0], lng: center[1],
    locationKind: "city", locationLabel: city + ", " + cityState + " · Approx. city center" };

  if (state) return { city, state, lat: states[state][1], lng: states[state][2],
    locationKind: "state", locationLabel: locality + " · Approx. state center" };

  const market = listedMarket(notes);
  if (market) {
    const coordinates = cities[cityKey(market.city) + "," + market.state.toLowerCase()];
    const [, lat, lng] = states[market.state];
    return { ...market, lat: coordinates?.[0] ?? lat, lng: coordinates?.[1] ?? lng,
      locationKind: "market", locationLabel: [market.city, market.state].filter(Boolean).join(", ") +
        " · Listed market only · " + (coordinates ? "Approx. city center" : "Approx. state center") };
  }
  const service = serviceStates[0];
  if (service && states[service]) return { city, state: service,
    lat: states[service][1], lng: states[service][2],
    locationKind: "service", locationLabel: service + " · Service state only · Approx. state center" };
  return null;
}
