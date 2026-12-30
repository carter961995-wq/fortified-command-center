import { NextResponse } from "next/server";
import { isDemoMode, isSupabaseConfigured } from "../../../../../lib/env";
import { requireDispatchOwner } from "../../../../../lib/integrations/dispatch-owner";
import { loadJobIntakeStore } from "../../../../../lib/integrations/job-intake";
import { reviewJob } from "../../../../../lib/integrations/job-ai-review";

export const runtime = "nodejs";

function localRequestAllowed(request: Request) {
  // Packaged Electron binds the server to 127.0.0.1; hosted installations must use owner auth.
  if (process.env.HOSTNAME !== "127.0.0.1") return false;
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  return /^127\.0\.0\.1(?::\d+)?$/.test(host) && origin === `http://${host}`;
}

export async function POST(request: Request) {
  const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const body = await request.json() as { id?: unknown; live?: unknown; expectedUpdatedAt?: unknown };
    if (typeof body.id !== "string" || typeof body.expectedUpdatedAt !== "string") {
      return json({ ok: false, error: "Select a current intake record." }, 400);
    }
    if (isSupabaseConfigured() && !isDemoMode()) {
      await requireDispatchOwner();
      const origin = request.headers.get("origin");
      const host = request.headers.get("host");
      if (!origin || new URL(origin).host !== host) return json({ ok: false, error: "Same-origin review required." }, 403);
    } else if (!localRequestAllowed(request)) {
      // Demo previews never use OpenAI; allow same-origin demo/dev only.
      if (!isDemoMode() || !request.headers.get("origin") || new URL(request.headers.get("origin")!).host !== request.headers.get("host")) {
        return json({ ok: false, error: "AI review requires owner sign-in or the local desktop app." }, 403);
      }
    }
    const store = await loadJobIntakeStore();
    const record = store.records.find(row => row.id === body.id);
    if (!record) return json({ ok: false, error: "Intake not found." }, 404);
    if (record.updatedAt !== body.expectedUpdatedAt) return json({ ok: false, error: "This intake changed. Refresh and review again." }, 409);
    const live = body.live === true && !isDemoMode();
    const review = await reviewJob(record, store.records, { live });
    if (isDemoMode()) review.apiEnabled = false;
    return json({ ok: true, review });
  } catch {
    return json({ ok: false, error: "AI review could not be completed. Refresh and try local review." }, 400);
  }
}
