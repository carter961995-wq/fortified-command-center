import { NextResponse } from "next/server";
import { z } from "zod";
import { entrySchema, validateRegister } from "../../../lib/operations";
import { packSchema } from "../../../lib/operations-import";
import { changeRegister } from "../../../lib/operations-store";
import { importOperatingRecords } from "../../../src/lib/demo-client";
import { isLiveLocalMode } from "../../../lib/env";
const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    revision: z.number().int().nonnegative(),
    entry: entrySchema,
  }),
  z.object({
    action: z.literal("import"),
    revision: z.number().int().nonnegative(),
    pack: packSchema,
  }),
  z.object({
    action: z.literal("removeAllocation"),
    revision: z.number().int().nonnegative(),
    id: z.string(),
  }),
]);
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("origin") !== new URL(req.url).origin &&
      req.headers.get("origin") !== "http://" + req.headers.get("host") &&
      req.headers.get("origin") !== "https://" + req.headers.get("host")
    )
      throw Error("Open Operations in Command Center to save.");
    const body = requestSchema.parse(await req.json());
    let added = 0;
    const revision = await changeRegister(body.revision, (current) => {
      if (body.action === "save") {
        const old = current.entries.find((r) => r.id === body.entry.id);
        if (old && old.kind !== body.entry.kind)
          throw Error("Record type cannot change.");
        return [
          ...current.entries.filter((r) => r.id !== body.entry.id),
          body.entry,
        ];
      }
      if (body.action === "removeAllocation")
        return current.entries.filter(
          (r) => r.id !== body.id || r.kind !== "allocation",
        );
      if (!isLiveLocalMode())
        throw Error("Import this desktop pack in local production mode.");
      const existing = new Set(current.entries.map((r) => r.id));
      const entries = current.entries.concat(
        body.pack.entries.filter((r) => !existing.has(r.id)),
      );
      validateRegister(entries);
      added = importOperatingRecords(body.pack);
      return entries;
    });
    return NextResponse.json({ revision, added });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof z.ZodError
            ? e.issues
                .map((i) => i.path.join(".") + " " + i.message)
                .slice(0, 3)
                .join(" · ")
            : e instanceof Error
              ? e.message
              : "Could not save.",
      },
      { status: 400 },
    );
  }
}
