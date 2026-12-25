import { mkdir, writeFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { userDataDir } from "../../../lib/file-lock";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  entrySchema,
  mergeDocumentLinks,
  validateRegister,
} from "../../../lib/operations";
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
  let newFile: string | undefined;
  try {
    if (
      req.headers.get("origin") !== new URL(req.url).origin &&
      req.headers.get("origin") !== "http://" + req.headers.get("host") &&
      req.headers.get("origin") !== "https://" + req.headers.get("host")
    )
      throw Error("Open Operations in Command Center to save.");
    const form = req.headers
      .get("content-type")
      ?.startsWith("multipart/form-data")
      ? await req.formData()
      : null;
    const body = requestSchema.parse(
      form ? JSON.parse(String(form.get("record"))) : await req.json(),
    );
    let pdf: Buffer | undefined;
    if (form) {
      const file = form.get("file");
      if (
        !isLiveLocalMode() ||
        body.action !== "save" ||
        body.entry.kind !== "document" ||
        !body.entry.parent
      )
        throw Error("Open the desktop document folder to attach a PDF.");
      if (
        !(file instanceof File) ||
        file.size < 5 ||
        file.size > 15 * 1024 * 1024
      )
        throw Error("Choose a PDF up to 15 MB.");
      pdf = Buffer.from(await file.arrayBuffer());
      if (pdf.subarray(0, 5).toString() !== "%PDF-")
        throw Error("Choose a PDF document.");
    }
    let added = 0;
    const revision = await changeRegister(body.revision, async (current) => {
      if (body.action === "save") {
        const old = current.entries.find((r) => r.id === body.entry.id);
        if (old && old.kind !== body.entry.kind)
          throw Error("Record type cannot change.");
        if (
          old?.kind === "document" &&
          old.parent &&
          old.parent !== body.entry.parent
        )
          throw Error("Document owner cannot change.");
        if (pdf) {
          const id = randomUUID(),
            folder = path.join(userDataDir(), "contractor-files");
          await mkdir(folder, { recursive: true, mode: 0o700 });
          newFile = path.join(folder, id + ".pdf");
          await writeFile(newFile, pdf, { mode: 0o600, flag: "wx" });
          body.entry.fileUrl = "/api/contractor-files/" + id;
        }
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
      validateRegister(mergeDocumentLinks(current.entries, body.pack.entries));
      const result = importOperatingRecords(body.pack);
      added = result.added;
      const incoming = body.pack.entries.map((r) =>
        r.kind === "document" && r.parent
          ? {
              ...r,
              parent:
                result.remap.get("subcontractors:" + r.parent) ?? r.parent,
            }
          : r,
      );
      const entries = mergeDocumentLinks(current.entries, incoming);
      return entries;
    });
    return NextResponse.json({ revision, added });
  } catch (e) {
    if (newFile) await unlink(newFile).catch(() => {});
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
