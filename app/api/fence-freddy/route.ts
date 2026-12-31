import { isDemoMode, isSupabaseConfigured } from "../../../lib/env";
import { readRegister } from "../../../lib/operations-store";
import { requireDispatchOwner } from "../../../lib/integrations/dispatch-owner";
import { askFreddy, FreddyError, getFreddySources } from "../../../lib/integrations/fence-freddy";
import { loadGptStore } from "../../../lib/integrations/gpt-bridge";
import { freddyEnabled, FREDDY_MODEL } from "../../../lib/integrations/job-ai-review";
import { loadJobIntakeStore } from "../../../lib/integrations/job-intake";

export const runtime = "nodejs";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function canUse(request: Request) {
  const host = request.headers.get("host"), origin = request.headers.get("origin");
  if (!host || !origin || !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return false;
  if (isSupabaseConfigured() && !isDemoMode()) {
    if (origin !== "https://" + host) return false;
    try { await requireDispatchOwner(); return true; } catch { return false; }
  }
  return process.env.HOSTNAME === "127.0.0.1" && /^127\.0\.0\.1(?::\d+)?$/.test(host) && origin === "http://" + host;
}

export async function POST(request: Request) {
  if (!(await canUse(request))) return json({ok:false,error:"Open Fence Freddy in the desktop app or sign in as the workspace owner."},403);
  try {
    const raw = await request.text();
    if (raw.length > 68000) throw new FreddyError("This message is too large.",413);
    const body = JSON.parse(raw);
    if (!body || !["ask","status"].includes(body.action)) throw new FreddyError("Invalid request.");
    if (isDemoMode()) {
      if (body.action === "ask") throw new FreddyError("Live AI is off in demo mode.",403);
      return json({ok:true,model:FREDDY_MODEL,enabled:false,sources:[],notice:"Demo mode does not load private references."});
    }
    const id = body.jobId;
    if (id !== undefined && (typeof id !== "string" || !id.trim() || id.length > 240)) throw new FreddyError("Invalid job.");
    const job = id ? (await loadJobIntakeStore()).records.find(r => r.id === id) : undefined;
    if (id && !job) throw new FreddyError("Job unavailable. Reopen it from Job Intake.",404);
    const [bible,register] = await Promise.all([loadGptStore(),readRegister().catch(()=>null)]);
    const sources = getFreddySources(bible,register?.entries ?? [],job);
    if (body.action === "status") {
      return json({ok:true,model:FREDDY_MODEL,enabled:freddyEnabled(),sources,
        notice:register ? undefined : "Estimating rates unavailable. Fence Bible entries are still available.",
        job:job && {id:job.id,updatedAt:job.updatedAt,label:job.parsed.workOrderNumber ? "WO "+job.parsed.workOrderNumber : "Selected intake"},
      });
    }
    return json({ok:true,...await askFreddy(body,sources,job)});
  } catch (e) {
    if (e instanceof FreddyError) return json({ok:false,error:e.message},e.status);
    if (e instanceof SyntaxError) return json({ok:false,error:"Invalid request."},400);
    return json({ok:false,error:"Unable to load this workspace. No automatic retry was made."},500);
  }
}
