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

// Older directory exports store "territory · scope · status · follow-up" in notes.
// Parse only the scope before a known status. Never use the name, past job text,
// or follow-up instructions, and never write these search hints to routing data.
const scopeRules: [string, RegExp][] = [
  ["Fencing", /\bfenc(?:e|es|ing)\b(?!\s+(?:washing|cleaning))|\bchain[ -]?link\b/i],
  ["Gates & operators", /\bgates?\b|\bgate[ -]?operators?\b|\baccess control\b/i],
  ["Welding & fabrication", /\b(?:weld(?:ing|ers?)?|fabricat(?:ion|ors?))\b/i],
  ["Commercial doors", /\bdoors?\b|\broll[ -]?up grilles?\b/i],
  ["Glass & windows", /\b(?:glass|glazing|windows?)\b/i],
  ["Fire watch", /\bfire[ -]?watch\b/i],
  ["Security", /\bsecurity\b(?!\s+grille)|\bguard services?\b/i],
  ["General repairs", /\bgeneral (?:repairs?|maintenance|services?)\b|\bmiscellaneous work orders?\b|\bhandyman\b/i],
  ["Cleaning & grounds", /\b(?:washing|cleaning|lawn care|landscaping|grounds)\b/i],
  ["Permitting", /\bpermit(?:s|ting)?\b/i],
  ["HVAC", /\bhvacr?\b|\bheating and cooling\b/i],
  ["Electrical", /\belectric(?:al|ians?)?\b/i],
];

const statusPrefix = /^(?:restored by owner|owner-listed contractor|dispatch paused|contacted, pending|declined|job-specific requests|active dispatches|lead contacted|service on hold|onboarding in progress|service suspended|do not dispatch|historical, unconfirmed|existing relationship|historical subcontractor|past vendor|owner-selected|unranked|inactive email|prospective)\b/i;

export function directoryProfile(row: Record<string, unknown>) {
  const saved = recordedTrades(row.trades ?? row.trade_types);
  const explicit = { trades: saved, hint: "" };
  if (saved.length || typeof row.notes !== "string") return explicit;
  // Multiline directory exports keep the requested service on line three.
  const service = row.notes.split(/\r?\n/, 3)[2]?.split("·", 1)[0].trim();
  if (service && /^(?:exterior )?fire[ -]?watch$/i.test(service)) {
    return { trades: ["Fire watch"], hint: "Verify scope" };
  }
  const parts = row.notes.split("\n", 1)[0].split(/\s+·\s+/);
  const boundary = parts.findIndex((text, i) => i >= 2 && statusPrefix.test(text));
  if (boundary < 2) return explicit;
  // Coverage qualifiers can have their own field before the scope.
  let start = boundary - 1;
  if (/^emergency fence repairs?$/i.test(parts[start]) && start > 1) start--;
  const scope = parts.slice(start, boundary).join(" ").replace(/;\s*mobile welding asked, not confirmed\b/i, "");
  const trades = scopeRules.filter(([, rule]) => rule.test(scope)).map(([label]) => label);
  const status = parts[boundary].match(statusPrefix)?.[0] ?? "";
  const hint = /^(?:do not dispatch|service suspended|service on hold|dispatch paused|declined|inactive email)/i.test(status)
    ? status : "Verify scope";
  return { trades, hint };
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
  const rows = records.map((row) => {
    const { trades, hint } = directoryProfile(row);
    return { ...row, trades, tradeHint: hint };
  });
  const matches = rows.filter((row) =>
    (!status || row.status === status) &&
    matchesTradeFilter(row.trades, trade) &&
    (!term || fields.some((key) => String(row[key] ?? "").toLowerCase().includes(term)))
  );
  const page = Math.max(1, Math.min(Math.trunc(filters.page), Math.ceil(matches.length / pageSize)));
  return {
    rows: matches.slice((page - 1) * pageSize, page * pageSize),
    total: matches.length, page, pageSize, trades: tradeOptions(rows, trade)
  };
}
