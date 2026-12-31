import { z } from "zod";
import { mergePack, packSchema } from "./operations-import.ts";

export const sectionNames = ["Contractors", "Suppliers", "Project contacts", "Prices and orders", "Qualification", "Coverage map", "Fire watch", "Contractor files"] as const;
const section = z.object({
  title: z.enum(sectionNames),
  columns: z.array(z.string().min(1).max(140)).min(1).max(24),
  rows: z.array(z.array(z.string().max(40000)).max(24)).max(20000),
}).strict().refine(s => s.rows.every(r => r.length === s.columns.length), "Columns do not match.");
export const bookSchema = z.object({
  format: z.literal("fortified-black-book-v1"),
  updated: z.iso.date(),
  sections: z.array(section).min(1).max(sectionNames.length),
  pack: packSchema,
}).strict().superRefine(({sections, pack}, ctx) => {
  const subs = pack.tables.subcontractors;
  const fail = (message:string) => ctx.addIssue({code:"custom", message});
  if (pack.entries.length || Object.entries(pack.tables).some(([key,rows]) => key !== "subcontractors" && rows?.length))
    fail("Import only subcontractor profiles in a Black Book.");
  if (new Set(sections.map(s => s.title)).size !== sections.length ||
      !subs.length || sections.find(s => s.title === "Contractors")?.rows.length !== subs.length)
    fail("Supply one directory row per contractor.");
  if (subs.some(r => r.status !== "inactive" && r.status !== "blocked"))
    fail("Imported contacts must stay inactive or blocked.");
  if (new Set(subs.map(r=>r.id)).size !== subs.length ||
      new Set(subs.map(r=>r.company_name.trim().toLowerCase())).size !== subs.length)
    fail("Duplicate contractor identifiers.");
});
export type Book = z.infer<typeof bookSchema>;
export type BookView = Pick<Book,"updated"|"sections">;

export function mergeDirectory(snapshot: Parameters<typeof mergePack>[0], book: Book) {
  const result = mergePack(snapshot,book.pack);
  let holds = 0;
  for (const source of book.pack.tables.subcontractors) {
    const id = result.remap.get("subcontractors:"+source.id);
    const row = result.tables.subcontractors.find(r => r.id === id);
    if (!row) throw Error("Could not match a contractor.");
    // A directory import cannot authorize dispatch. Respect existing edits and stricter holds.
    if (source.status === "blocked" && row.status !== "blocked") {
      row.status = "blocked"; holds++;
    } else if (!row.status) {
      row.status = "inactive"; result.enriched = true;
    }
  }
  return { ...result, holds };
}
