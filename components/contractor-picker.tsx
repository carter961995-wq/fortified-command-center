"use client";

import { useState } from "react";
import { matchesTradeFilter, tradeOptions } from "../lib/contractor-trades";

type Option = { value: string; label: string; trades?: string[] };

export function DirectoryTradeFilter({ trade, options }: { trade: string; options: string[] }) {
  return (
    <select aria-label="Filter contractors by trade" name="trade" className="min-w-0 max-w-xs"
      defaultValue={trade} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
      <option value="">All trades</option>
      {options.map((item) => <option key={item}>{item}</option>)}
    </select>
  );
}

export function ContractorPicker({ name, label, options, defaultValue, required, compact = false }: {
  name: string; label: string; options: Option[]; defaultValue?: string; required?: boolean; compact?: boolean;
}) {
  const [trade, setTrade] = useState("");
  const [query, setQuery] = useState("");
  const [value, setValue] = useState(defaultValue ?? "");
  const needle = query.trim().toLowerCase();
  const filtered = options.filter((item) =>
    matchesTradeFilter(item.trades, trade) && item.label.toLowerCase().includes(needle)
  );
  // A filter should never silently reassign a saved job or clear an existing selection.
  const outside = value && !filtered.some((item) => item.value === value);
  const current = outside ? options.find((item) => item.value === value) : null;

  return (
    <div className="grid min-w-0 gap-2">
      <label>
        {compact ? "Cost contractor trade" : "Contractor trade"}
        <select value={trade} onChange={(event) => setTrade(event.target.value)}>
          <option value="">All trades</option>
          {tradeOptions(options).map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      {!compact && <input aria-label={`Search ${label}`} placeholder="Search contractors…" value={query}
        onChange={(event) => setQuery(event.target.value)} />}
      <label>
        {label}
        <select name={name} required={required} value={value} onChange={(event) => setValue(event.target.value)}>
          <option value="">{required ? "Select…" : "No subcontractor"}</option>
          {outside && <option value={value}>{current?.label ?? "Current selection"} · outside filter</option>}
          {filtered.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
        </select>
      </label>
      <span className="text-xs text-slate-300" role="status">
        {filtered.length ? `${filtered.length} matching contractor${filtered.length === 1 ? "" : "s"}` : "No matching contractors"}
        {outside ? " · Current selection kept" : ""}
      </span>
    </div>
  );
}
