import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { userDataDir, withFileLock } from "./file-lock";
import { getSessionContext } from "./data";
import { isSupabaseConfigured, isDemoMode } from "./env";
import {
  registerSchema,
  validateRegister,
  type Entry,
  type Register,
} from "./operations";

const local = () => !isSupabaseConfigured() || isDemoMode();
const file = () =>
  path.join(
    userDataDir(),
    isDemoMode() ? "operations-demo.json" : "operations.json",
  );
async function staff() {
  const ctx = await getSessionContext();
  if (
    !ctx.user ||
    !ctx.supabase ||
    !["owner", "admin", "dispatcher"].includes(String(ctx.profile?.role))
  )
    throw Error("Staff access is required.");
  return ctx.supabase;
}
export async function readRegister(): Promise<Register> {
  const db = await staff();
  if (local()) {
    try {
      return registerSchema.parse(JSON.parse(await readFile(file(), "utf8")));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  } else {
    const { data, error } = await db
      .from("operations_register")
      .select("revision,entries")
      .eq("id", 1)
      .single();
    if (error)
      throw Error(
        "Could not read operations. Apply the operations_register migration and verify staff access.",
      );
    return registerSchema.parse(data);
  }
  return { revision: 0, entries: [] };
}
export async function changeRegister(
  revision: number,
  update: (r: Register) => Promise<Entry[]> | Entry[],
) {
  return withFileLock("operations-register", async () => {
    const old = await readRegister();
    if (old.revision !== revision)
      throw Error("Operations changed in another window. Refresh and retry.");
    const entries = await update(old);
    validateRegister(entries);
    const next = registerSchema.parse({ revision: revision + 1, entries });
    if (local()) {
      await mkdir(userDataDir(), { recursive: true });
      const temp = file() + "." + randomUUID() + ".tmp";
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file());
    } else {
      const db = await staff();
      const { data, error } = await db
        .from("operations_register")
        .update(next)
        .eq("id", 1)
        .eq("revision", revision)
        .select("id")
        .maybeSingle();
      if (error || !data)
        throw Error(
          "Update failed or another operator saved first. Refresh and retry.",
        );
    }
    return next.revision;
  });
}
