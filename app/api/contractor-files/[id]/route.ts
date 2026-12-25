import { readFile } from "node:fs/promises";
import path from "node:path";
import { readRegister } from "../../../../lib/operations-store";
import { userDataDir } from "../../../../lib/file-lock";
import { isLiveLocalMode } from "../../../../lib/env";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isLiveLocalMode() || !/^[0-9a-f-]{36}$/i.test(id))
    return new Response("File unavailable.", { status: 404 });
  const register = await readRegister();
  const record = register.entries.find(
    (r) => r.kind === "document" && r.fileUrl === "/api/contractor-files/" + id,
  );
  if (!record) return new Response("File unavailable.", { status: 404 });
  try {
    const bytes = await readFile(
      path.join(userDataDir(), "contractor-files", id + ".pdf"),
    );
    const filename =
      record.label
        .replace(/[^A-Za-z0-9 _-]/g, " ")
        .trim()
        .slice(0, 100) || "Document";
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="' + filename + '.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("File unavailable.", { status: 404 });
  }
}
