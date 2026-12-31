import { readFile, mkdir, rename, writeFile, unlink, copyFile, constants } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isLiveLocalMode } from "../../../lib/env";
import { userDataDir, withFileLock } from "../../../lib/file-lock";
import { bookSchema, mergeDirectory, type Book } from "../../../lib/black-book";
import { loadLocalSnapshotSync, saveLocalSnapshotSync } from "../../../src/lib/demo-persist";
import { reloadLocalData } from "../../../src/lib/demo-client";

export const dynamic = "force-dynamic";
const json = (value:unknown,status=200) => Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const bookPath = () => path.join(userDataDir(),"black-book.json");
function local(req:Request) {
  const host = req.headers.get("host") || "";
  const origin = req.headers.get("origin");
  return isLiveLocalMode() && process.env.HOSTNAME === "127.0.0.1" &&
    /^127\.0\.0\.1:\d+$/.test(host) && (!origin || origin === "http://"+host) &&
    ["same-origin","none",null].includes(req.headers.get("sec-fetch-site"));
}
function view(book:Book) { return {updated:book.updated,sections:book.sections}; }
export async function GET(req:Request) {
  if(!local(req)) return json({error:"Open Black Book on the local computer."},403);
  try {
    return json({book:view(bookSchema.parse(JSON.parse(await readFile(bookPath(),"utf8"))))});
  } catch(e) {
    if((e as NodeJS.ErrnoException).code==="ENOENT") return json({book:null});
    return json({error:"The saved Black Book could not be read. Check the file before importing."},500);
  }
}
export async function POST(req:Request) {
  if(!local(req) || !req.headers.get("origin")) return json({error:"Use Black Book in the local app."},403);
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json") return json({error:"Choose a Black Book JSON file."},415);
  const max = 12*1024*1024;
  if(Number(req.headers.get("content-length"))>max) return json({error:"File exceeds 12 MB."},413);
  const bytes = await req.arrayBuffer();
  if(bytes.byteLength>max) return json({error:"File exceeds 12 MB."},413);
  const parsed = bookSchema.safeParse(await Promise.resolve().then(()=>JSON.parse(new TextDecoder().decode(bytes))).catch(()=>null));
  if(!parsed.success) return json({error:"Choose a valid Fortified Black Book export."},400);
  const book = parsed.data;
  try {
    return await withFileLock("operations-register", async()=>{
      const file = bookPath();
      const uid = randomUUID();
      const tmp = file+"."+uid+".tmp";
      const previous = await readFile(file,"utf8").catch(e=>{if(e.code!=="ENOENT") throw e; return null;});
      if(previous && bookSchema.parse(JSON.parse(previous)).updated>book.updated)
        return json({error:"A newer Black Book is already saved."},409);
      const original = loadLocalSnapshotSync();
      const result = mergeDirectory(original??{},book);
      const changed = !!(result.added || result.enriched || result.holds);
      const encoded = JSON.stringify(book);
      const backupDir = path.join(userDataDir(),"book-backups",uid);
      if ((previous && previous!==encoded) || (original && changed)) {
        await mkdir(backupDir,{recursive:true,mode:0o700});
        if(previous) await copyFile(file,path.join(backupDir,"black-book.json"),constants.COPYFILE_EXCL);
        if(original) await copyFile(path.join(userDataDir(),"local-records.json"),path.join(backupDir,"local-records.json"),constants.COPYFILE_EXCL);
      }
      if (previous!==encoded) await writeFile(tmp,encoded,{mode:0o600,flag:"wx"});
      try {
        if (changed) saveLocalSnapshotSync(result.tables);
        if (previous!==encoded) await rename(tmp,file);
      } catch(e) {
        await unlink(tmp).catch(()=>{});
        if(changed && original) saveLocalSnapshotSync(original);
        else if(changed && !original) await unlink(path.join(userDataDir(),"local-records.json")).catch(()=>{});
        throw e;
      }
      if(changed) reloadLocalData();
      return json({book:view(book),added:result.added,holds:result.holds});
    });
  } catch {
    return json({error:"Could not merge the directory. Check duplicate companies and local file permissions."},409);
  }
}
