"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, BookOpen, Calculator, ClipboardList, Fence, Plus, Search, Wrench, X } from "lucide-react";
import styles from "./fence-freddy.module.css";

type Note = { id: string; title: string; category: string; preview: string };
type Status = {
  enabled: boolean;
  notice?: string;
  model: string;
  job?: { id: string; label: string; updatedAt: string };
  sources: Note[];
};
type Reply = { answer: string; model: string; usedSources: string[] };
type Turn = Reply & { question: string; context: string };
type Message = { role: "assistant" | "user"; content: string };

const starters = [
  { title: "Check a takeoff", icon: ClipboardList, text: "Check my takeoff for missing materials. Separate fence runs, terminals, gate posts, fittings and concrete. Ask me for missing dimensions before calculating.\n\n" },
  { title: "Troubleshoot a gate", icon: Wrench, text: "Help me identify the likely causes of a gate problem. Ask for the operator model and symptoms first. Flag anything that requires a qualified technician.\n\n" },
  { title: "Review a bid", icon: Calculator, text: "Check the scope and gross margin on this bid. Separate confirmed costs from allowances and flag any missing labor, freight or equipment.\n\n" },
];

// Never carry details from a removed job or note into a later request.
function recentMessages(turns: Turn[], context: string, question: string) {
  const messages: Message[] = [{ role: "user", content: question }];
  let length = question.length;
  for (let i = turns.length - 1; i >= 0 && messages.length < 7; i--) {
    const turn = turns[i];
    length += turn.question.length + turn.answer.length;
    if (turn.context !== context || length > 16000) break;
    messages.unshift({ role: "user", content: turn.question }, { role: "assistant", content: turn.answer });
  }
  return messages;
}

async function request<T>(payload: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/fence-freddy", {
    method: "POST",
    signal,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) {
    throw new Error(data?.error || "Could not reach Fence Freddy. Check your connection.");
  }
  return data;
}

export function FenceFreddyPanel({ initialJobId }: { initialJobId?: string }) {
  return <Session key={initialJobId || ""} initialJobId={initialJobId} />;
}

function Session({ initialJobId }: { initialJobId?: string }) {
  const [status, setStatus] = useState<Status>();
  const [lookupError, setLookupError] = useState("");
  const [revision, setRevision] = useState(0);
  const [includeJob, setIncludeJob] = useState(!!initialJobId);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const [sendError, setSendError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    request<Status>({ action: "status", jobId: initialJobId }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setStatus(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLookupError(error.message || "Could not load your workspace.");
      });
    return () => controller.abort();
  }, [initialJobId, revision]);

  useEffect(() => {
    const list = thread.current;
    if (list) list.scrollTop = list.lastElementChild instanceof HTMLElement && turns.length && !pending
      ? list.lastElementChild.offsetTop - 12
      : list.scrollHeight;
  }, [turns.length, pending]);

  const job = includeJob ? status?.job : undefined;
  const notes = (status?.sources ?? []).filter((item) => job || item.category !== "Job exception");
  const titleFor = (id: string) => notes.find((item) => item.id === id)?.title || id;
  const query = search.trim().toLowerCase();
  const filtered = notes.filter((item) =>
    [item.title, item.category, item.preview].join(" ").toLowerCase().includes(query)
  );
  const context = JSON.stringify([job?.id, job?.updatedAt, ...selected.slice().sort()]);
  const question = draft.trim();
  const messages = recentMessages(turns, context, question);
  const historyCount = (messages.length - 1) / 2;
  const tooLong = draft.length > 3000;
  const canSend = !!status?.enabled && !!question && !pending && !tooLong;
  const selectedCount = selected.length;

  function toggle(id: string) {
    setSelected((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : current.length < 3 ? [...current, id] : current);
  }

  function toggleJob(include: boolean) {
    setIncludeJob(include);
    if (!include) {
      setSelected((current) => current.filter((id) =>
        notes.some((note) => note.id === id && note.category !== "Job exception")));
    }
  }

  function newChat() {
    setTurns([]);
    setSelected([]);
    setIncludeJob(false);
    setSearch("");
    setDraft("");
    setSendError("");
    input.current?.focus();
  }

  async function send() {
    if (!canSend || sending.current) return;
    sending.current = true;
    setSendError("");
    setPending(question);
    try {
      const reply = await request<Reply>({
        action: "ask",
        messages,
        sourceIds: selected,
        jobId: job?.id,
        expectedUpdatedAt: job?.updatedAt,
      });
      if (!reply.answer?.trim()) throw new Error("Freddy returned an empty answer. Your draft is still here.");
      setTurns((previous) => [...previous, { ...reply, context, question }]);
      setDraft("");
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "No response received. Your draft is still here.");
    } finally {
      sending.current = false;
      setPending("");
      input.current?.focus();
    }
  }

  return (
    <div className={styles.workspace}>
      <header className={styles.heading}>
        <div className={styles.identity}>
          <span className={styles.brand}><Fence aria-hidden size={27} /></span>
          <div>
            <h1>Fence Freddy</h1>
            <div className={styles.status}>
              {status ? <><span data-live={status.enabled}>{status.enabled ? "Live AI enabled" : "Live AI is off"}</span> · {status.model}</>
                : lookupError ? "Unavailable" : "Checking connection…"}
            </div>
          </div>
        </div>
        <button type="button" className={styles.reset} onClick={newChat} disabled={!!pending}>
          <Plus size={16} aria-hidden /> New chat
        </button>
      </header>
      {lookupError && (
        <div className={styles.alert} role="alert">
          {lookupError}{" "}
          <button type="button" onClick={() => { setLookupError(""); setRevision(revision + 1); }}>Check again</button>
          {initialJobId && <Link href="/fence-freddy">Open without job</Link>}
        </div>
      )}
      <div className={styles.layout}>
        <section className={styles.chat} aria-label="Fence Freddy chat">
          {status && !status.enabled && (
            <div className={styles.notice}>
              Search saved entries for free. To chat on desktop, open <strong>Fortified → AI Connection</strong>.
            </div>
          )}
          {status?.job && (
            <label className={styles.job}>
              <input type="checkbox" checked={includeJob} disabled={!!pending}
                onChange={(event) => toggleJob(event.target.checked)} />
              <span>Include job · <strong>{status.job.label}</strong></span>
            </label>
          )}
          {!turns.length && !pending ? (
            <div className={styles.intro}>
              <h2>What are we working on?</h2>
              <p>Select a starting question or describe the job below.</p>
              <div className={styles.starters}>
                {starters.map(({ title, icon: Icon, text }) => (
                  <button key={title} type="button" onClick={() => {
                    setDraft((value) => text + value);
                    input.current?.focus();
                  }}>
                    <Icon size={19} aria-hidden /> {title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.thread} role="log" aria-label="Conversation" tabIndex={0} ref={thread}>
              {turns.map((turn, index) => (
                <div key={index} className={styles.turn}>
                  <p className={styles.question}>{turn.question}</p>
                  <h3>Fence Freddy <span>{turn.model}</span></h3>
                  <p className={styles.answer}>{turn.answer}</p>
                  {turn.usedSources?.length > 0 && (
                    <p className={styles.references}>Sources · {turn.usedSources.map(titleFor).join(" · ")}</p>
                  )}
                </div>
              ))}
              {pending && (
                <div className={styles.turn}>
                  <p className={styles.question}>{pending}</p>
                  <p role="status" className={styles.references}>Freddy is reviewing your question…</p>
                </div>
              )}
            </div>
          )}
          <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); void send(); }}>
            {sendError && <p className={styles.alert} role="alert">{sendError}</p>}
            <div className={styles.attachments}>
              <button type="button" onClick={() => searchBox.current?.focus()} disabled={!status}>
                <BookOpen size={15} aria-hidden /> Fence Bible · {selectedCount}/3
              </button>
              {selected.map((id) => (
                <button key={id} type="button" disabled={!!pending} onClick={() => toggle(id)}
                  aria-label={`Remove ${titleFor(id)}`}>
                  <span>{titleFor(id)}</span><X size={14} aria-hidden />
                </button>
              ))}
            </div>
            <div className={styles.inputBox}>
              <textarea aria-label="Ask Fence Freddy" ref={input} rows={3} value={pending ? "" : draft}
                placeholder="Ask about a fence, gate or estimate…" readOnly={!!pending}
                autoComplete="off" spellCheck={false} aria-invalid={tooLong} aria-describedby="freddy-cost freddy-limit"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }} />
              <div className={styles.actions}>
                <span id="freddy-limit" className={tooLong ? styles.over : undefined}>
                  {tooLong ? `Remove ${draft.length - 3000} characters` : `${pending ? 0 : draft.length} / 3,000`}
                </span>
                <button type="submit" disabled={!canSend}>
                  {pending ? "Sending…" : "Send"} <ArrowUp size={16} aria-hidden />
                </button>
              </div>
            </div>
            <p id="freddy-cost" className={styles.billing}>
              Send uses the paid OpenAI API and shares your question{job ? ", the checked job" : ""}
              {selectedCount ? `, ${selectedCount} selected ${selectedCount === 1 ? "note" : "notes"}` : ""}
              {historyCount ? ` and ${historyCount} recent ${historyCount === 1 ? "exchange" : "exchanges"}` : ""}.
              {" "}10 requests/day and 100/month shared with job reviews.
              {turns.length > 0 && historyCount === 0 && " Earlier messages won’t be sent."}
            </p>
          </form>
        </section>

        <aside aria-label="Local Fence Bible lookup" className={styles.library}>
          <div className={styles.libraryHead}>
            <div className={styles.row}>
              <h2>Fence Bible</h2>
              <Link href="/fence-bible">Manage <ArrowUpRight size={14} aria-hidden /></Link>
            </div>
            {status?.notice && <p className={styles.footer}>{status.notice}</p>}
            <div className={styles.search}>
              <Search size={16} aria-hidden />
              <input type="search" placeholder="Find a rate, SOP or vendor" aria-label="Search Fence Bible" autoComplete="off"
                ref={searchBox} value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className={styles.row} role="status">
              <span>{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</span>
              <span>{selectedCount} of 3 selected</span>
            </div>
          </div>
          <div className={styles.notes}>
            {filtered.map((note) => {
              const chosen = selected.includes(note.id);
              return (
                <article key={note.id} className={styles.note} data-selected={chosen}>
                  <label>
                    <input type="checkbox" checked={chosen} disabled={!!pending || (!chosen && selectedCount >= 3)}
                      onChange={() => toggle(note.id)} aria-label={`Include ${note.title}`} />
                    <span><small>{note.category}</small>{note.title}</span>
                  </label>
                  {note.preview && <p>{note.preview}</p>}
                </article>
              );
            })}
            {!filtered.length && (
              <p className={styles.empty}>
                {!status ? (lookupError ? "Lookup unavailable." : "Loading entries…")
                  : notes.length ? "No matching entries. Try a different term."
                  : "No saved entries yet. Add a note in Fence Bible or a rate in National Operations → Estimating."}
              </p>
            )}
          </div>
          <div className={styles.footer}>Search is local. Choose up to 3 Fence Bible notes or saved rates.</div>
        </aside>
      </div>
    </div>
  );
}
