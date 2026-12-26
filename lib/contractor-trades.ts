// Directory filters use recorded trades only. They do not qualify a vendor or set dispatch rules.
const groups: Record<string, string[]> = {
  "Fencing": ["fence", "fences"],
  "Gates & operators": ["gate", "gates", "gate operator", "gate operators", "automatic gates", "gate automation"],
  "Welding & fabrication": ["weld", "welding", "mobile welding", "fabrication", "metal fabrication"],
  "Commercial doors": ["commercial door", "overhead doors", "overhead door", "door service", "doors"],
  "Glass & windows": ["glass", "windows", "glazing"],
  "Fire watch": ["firewatch", "fire watch services"],
  "Security": ["security guards", "security guard", "guard services"],
  "General repairs": ["general repair", "handyman"],
  "Cleaning & grounds": ["cleaning", "grounds", "lawn care", "pressure washing"],
  "Permitting": ["permits", "permit expediting"],
  "Electrical": ["electrician"],
  "HVAC": [],
  "Access control": [],
  "Bollards": ["bollard"],
  "Security grilles": ["security grille"],
  "Chain link": ["chain link fence", "chain link fencing"],
};
export const unspecifiedTrade = "Other / unspecified";
const normalize = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
const labels = new Map<string, string>();
for (const [group, aliases] of Object.entries(groups)) {
  for (const alias of [group, ...aliases]) labels.set(normalize(alias), group);
}

export function tradeLabel(input: string) {
  const key = normalize(input);
  return labels.get(key) ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export function recordedTrades(raw: unknown): string[] {
  const entries = Array.isArray(raw) ? raw : [raw];
  return entries.flatMap((entry) => typeof entry === "string" ? entry.split(/[,;|\n]/) : [])
    .map((value) => value.trim()).filter(Boolean);
}

export function contractorTrades(raw: unknown) {
  const trades = new Set(recordedTrades(raw).map(tradeLabel).filter(Boolean));
  if (trades.has("Chain link")) trades.add("Fencing");
  return trades.size ? [...trades] : [unspecifiedTrade];
}

export function tradeOptions(records: readonly { trades?: unknown }[], current = "") {
  const options = new Set(records.flatMap((row) => contractorTrades(row.trades)));
  if (current) options.add(current);
  return [...options].sort((a, b) => Number(a === unspecifiedTrade) - Number(b === unspecifiedTrade) || a.localeCompare(b));
}

export function matchesTradeFilter(trades: unknown, filter: string) {
  return !filter.trim() || contractorTrades(trades).includes(tradeLabel(filter));
}

export function contractorDirectory<T extends Record<string, unknown>>(
  records: T[], fields: string[], filters: { trade: string; status: string; q: string; page: number }, pageSize: number
) {
  const { trade, status, q } = filters;
  const term = q.trim().toLowerCase();
  const matches = records.filter((row) =>
    (!status || row.status === status) &&
    matchesTradeFilter(row.trades, trade) &&
    (!term || fields.some((key) => String(row[key] ?? "").toLowerCase().includes(term)))
  );
  const page = Math.max(1, Math.min(Math.trunc(filters.page), Math.ceil(matches.length / pageSize)));
  return {
    rows: matches.slice((page - 1) * pageSize, page * pageSize),
    total: matches.length, page, pageSize, trades: tradeOptions(records, trade)
  };
}
