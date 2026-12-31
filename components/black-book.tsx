"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Search, Upload, ExternalLink } from "lucide-react";
import type { BookView } from "../lib/black-book";

function Field({ label, text }:{label:string; text:string}) {
  const chunks = text.split(/(https:\/\/[^\s<>"]+|[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,})/g);
  const phone = /phone/i.test(label) && /^[+\d (.)-]+$/.test(text) && text.replace(/\D/g,"").length>=10;
  const style = "break-all text-orange-300 underline underline-offset-4";
  return <div className="border-t border-slate-700/80 py-3">
    <dt className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-400">{label}</dt>
    <dd className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-100">{phone ?
      <a className={style} href={"tel:"+text.replace(/[^\d+]/g,"")}>{text}</a> :
      chunks.map((v,i)=>i%2===0 ? v : v.startsWith("https://") ?
        <a key={i} href={v} target="_blank" rel="noreferrer" className={style}>{v.includes("mail.google.")?"View email":v.includes("chatgpt.site")?"Open map card":"Open source"} <ExternalLink className="inline size-3" /></a> :
        <a className={style} key={i} href={"mailto:"+v}>{v}</a>)}</dd>
  </div>;
}

export default function BlackBook(){
  const [book,setBook]=useState<BookView|null>(null);
  const [busy,setBusy]=useState(true);
  const [notice,setNotice]=useState("");
  const [group,setGroup]=useState(0);
  const [term,setTerm]=useState("");
  const [trade,setTrade]=useState("");
  const [selection,setSelection]=useState(0);
  const [limit,setLimit]=useState(50);
  const [pending,setPending]=useState<File|null>(null);
  async function load(file?:File){
    setBusy(true); setNotice("");
    try {
      if(file && file.size>12*1024*1024) throw Error("Choose a file smaller than 12 MB.");
      const res=await fetch("/api/black-book",file?{method:"POST",headers:{"Content-Type":"application/json"},body:file}:{cache:"no-store"});
      const result=await res.json();
      if(!res.ok) throw Error(result.error||"Could not open the Black Book.");
      setBook(result.book); setPending(null); setGroup(0); setTerm(""); setTrade(""); setSelection(0); setLimit(50);
      if(file) setNotice("Imported. "+result.added+" new contractor profiles. "+result.holds+" existing profiles placed on hold.");
    } catch(e) { setNotice(e instanceof Error? e.message:"Check the directory file."); }
    finally {setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  const section=book?.sections[group];
  const trades=useMemo(()=>section?.title==="Contractors"?Array.from(new Set(section.rows.flatMap(r=>(r[2] || "").split(" · ")))).filter(Boolean).sort():[],[section]);
  const results=useMemo(()=>{
    const words=term.toLowerCase().trim().split(/\s+/);
    return (section?.rows||[]).filter(r=>{
      if(trade&&!(r[2] || "").split(" · ").includes(trade)) return false;
      const joined=r.join(" ").toLowerCase();
      return words.every(w=>joined.includes(w));
    });
  },[term,section,trade]);
  const row=results[selection];
  const button="cursor-pointer rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold hover:border-orange-400";
  return <div className="mx-auto max-w-[1500px] text-slate-100">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="flex items-center gap-3 text-3xl font-black"><BookOpen className="size-8 text-orange-400"/>Black Book</h1>
      <p className="mt-2 text-sm text-slate-300">{book?"Saved on this computer · "+book.updated:"Private contractor and supplier directory"}</p></div>
      <div className="flex flex-wrap items-center gap-2"><Link className={button} href="/subcontractors">Subcontractors</Link>
      <label className={button+" relative flex items-center gap-2 focus-within:ring-2"}><Upload className="size-4"/>Import Black Book
      <input aria-label="Import Black Book" className="sr-only" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{setPending(e.target.files?.[0]||null);e.target.value="";}}/></label></div>
    </header>
    {pending&&<div className="my-4 rounded-lg border border-orange-300/50 p-4"><p className="mb-3 text-sm">Import {pending.name}? This replaces the directory snapshot and adds missing profiles. Local edits stay in place, existing records are backed up, and blocked contacts stay blocked. No contractor will be activated.</p>
      <button disabled={busy} onClick={()=>void load(pending)} className={button+" bg-orange-600"}>Confirm import</button> <button disabled={busy} className={button} onClick={()=>setPending(null)}>Cancel</button></div>}
    <div role="status" className="my-3 text-sm text-amber-200">{busy?"Opening Black Book…":notice}</div>
    {!book&&!busy&&!notice&&<div className="rounded-xl border border-slate-700 bg-slate-900 p-6"><h2 className="text-xl font-bold">Load your private directory</h2><p className="mt-2 text-sm text-slate-300">Choose your Black Book JSON file above. You can search contacts, supplier pricing and project history here after import.</p></div>}
    {book&&section&&<>
      <nav aria-label="Black Book sections" className="my-5 flex flex-wrap gap-2">
        {book.sections.map((s,i)=><button key={s.title} aria-pressed={group===i} className={button+(group===i?" border-orange-400 bg-orange-400/15 text-orange-200":" bg-slate-900")} onClick={()=>{setGroup(i);setTerm("");setTrade("");setSelection(0);setLimit(50);}}>{s.title} <span className="ml-1 text-slate-300">{s.rows.length}</span></button>)}
      </nav>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-slate-600 bg-slate-950 px-3"><Search className="size-4 shrink-0 text-slate-400"/>
        <input className="w-full bg-transparent py-3 text-sm outline-none" type="search" placeholder={"Search "+section.title.toLowerCase()} aria-label="Search Black Book" value={term} onChange={e=>{setTerm(e.target.value);setSelection(0);setLimit(50);}}/></label>
        {trades.length>0&&<select aria-label="Trade filter" className="max-w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-sm" value={trade} onChange={e=>{setTrade(e.target.value);setSelection(0);setLimit(50);}}><option value="">All trades</option>{trades.map(t=><option key={t}>{t}</option>)}</select>}
        <span className="text-sm text-slate-300">{results.length} of {section.rows.length}</span>
      </div>
      {row?<div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="max-h-[36vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 lg:max-h-[66vh]">{results.slice(0,limit).map((r,i)=>
          <button key={i} aria-pressed={selection===i} className={"block w-full cursor-pointer border-b border-slate-700 border-l-4 px-4 py-3 text-left "+(selection===i?"border-l-orange-400 bg-orange-400/10":"border-l-transparent hover:bg-slate-800")} onClick={()=>setSelection(i)}>
            <span className="block truncate font-bold">{r[0]}</span><span className="mt-1 block truncate text-sm text-slate-300">{r.slice(1,3).filter(Boolean).join(" · ")}</span>
            {group===0&&<span className="mt-1 block truncate text-sm text-amber-200">{r[3]}</span>}
          </button>)}
          {limit<results.length&&<button className={button+" m-3"} onClick={()=>setLimit(n=>n+50)}>Show more</button>}</div>
        <article key={group+"-"+selection+"-"+term+"-"+trade} className="max-h-[66vh] min-w-0 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5">
          <h2 className="mb-4 break-words text-xl font-bold">{row[0]}</h2>
          <dl>{row.map((v,i)=>i>0&&v?<Field key={i} label={section.columns[i]} text={v}/>:null)}</dl>
        </article>
      </div>:<p className="py-6 text-slate-300">No matches in this section. Try a different search or filter.</p>}
    </>}
  </div>;
}
