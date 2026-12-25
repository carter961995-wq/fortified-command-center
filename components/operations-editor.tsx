"use client";
import { useEffect, useRef, useState } from "react";
import { statuses, type Entry, type Kind } from "../lib/operations";
export const names: Record<Kind, string> = {
  document: "Compliance document",
  rate: "Pricing rule",
  review: "Weekly review",
  deposit: "Deposit",
  allocation: "Invoice allocation",
  closeout: "Closeout evidence",
  snapshot: "Accounting snapshot",
};
export function emptyEntry(kind: Kind): Entry {
  return {
    id: crypto.randomUUID(),
    kind,
    label: "",
    scope: "",
    order: "",
    amount: "",
    date: "",
    status: statuses[kind][0],
    note: "",
    source: "",
    parent: "",
  };
}
export default function Editor({
  initial,
  entries,
  companies,
  crews,
  invoices,
  orders,
  onSave,
  onClose,
  onRemove,
  documentOwner,
  allowFile,
}: {
  initial: Entry;
  entries: Entry[];
  companies: string[];
  crews: string[];
  orders: string[];
  invoices: { number: string; client: string }[];
  documentOwner?: string;
  allowFile?: boolean;
  onSave: (r: Entry, file?: File) => Promise<void>;
  onClose: () => void;
  onRemove: (id: string) => Promise<void>;
}) {
  const [attachment, setAttachment] = useState<File>();
  const [r, set] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  const field = (
    key: keyof Entry,
    label: string,
    opts: { list?: string; type?: string; required?: boolean } = {},
  ) => (
    <label>
      {label}
      <input
        {...opts}
        value={r[key] ?? ""}
        onChange={(e) => set({ ...r, [key]: e.target.value })}
      />
    </label>
  );
  const doSave = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };
  const title = {
    deposit: "Bank or advice reference",
    allocation: "Invoice reference",
    review: "Review topic",
    rate: "Item and unit",
    document: "Document type",
    closeout: "Evidence description",
    snapshot: "Report name",
  }[r.kind];
  return (
    <dialog
      className="ops-dialog"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void doSave(() => onSave(r, attachment));
        }}
      >
        <div className="ops-bar">
          <h2>{names[r.kind]}</h2>
          <button type="button" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="ops-fields">
          {r.kind === "allocation" && (
            <label>
              Deposit
              <select
                required
                value={r.parent}
                onChange={(e) => {
                  const d = entries.find((d) => d.id === e.target.value);
                  set({ ...r, parent: e.target.value, scope: d?.scope ?? "" });
                }}
              >
                <option value="">Select deposit</option>
                {entries
                  .filter((d) => d.kind === "deposit")
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.scope} · {d.label} · USD {d.amount}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {field("label", title, {
            required: true,
            list: r.kind === "allocation" ? "ops-invoices" : undefined,
          })}
          {r.kind === "document" && (documentOwner || r.parent) ? (
            <p>Document owner · {documentOwner || r.scope}</p>
          ) : r.kind === "allocation" ? (
            <p>Client · {r.scope || "Select a deposit"}</p>
          ) : (
            field(
              "scope",
              r.kind === "document"
                ? "Contractor"
                : r.kind === "review"
                  ? "Reviewer / owner"
                  : r.kind === "snapshot"
                    ? "Reporting scope"
                    : "Client or scope",
              { list: r.kind === "document" ? "ops-crews" : "ops-companies" },
            )
          )}
          <label>
            Status
            <select
              value={r.status}
              onChange={(e) => set({ ...r, status: e.target.value })}
            >
              {statuses[r.kind].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {field(
            "date",
            r.kind === "document"
              ? "Expiration date"
              : r.kind === "review"
                ? "Review date"
                : r.kind === "snapshot"
                  ? "Report as of"
                  : "Date",
            { type: "date" },
          )}
          {["deposit", "allocation", "snapshot", "rate"].includes(r.kind) &&
            field("amount", "Amount (USD)", { required: true })}
          {["allocation", "rate", "closeout"].includes(r.kind) &&
            field("order", "Customer work order or job", {
              list: "ops-orders",
            })}
          {r.kind === "document" && (
            <>
              {r.fileUrl?.startsWith("/api/contractor-files/") ? (
                <p>PDF saved on this computer.</p>
              ) : (
                field("fileUrl", "Private document link", { type: "url" })
              )}
              {allowFile && (
                <label>
                  Attach PDF (up to 15 MB)
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setAttachment(e.target.files?.[0])}
                  />
                </label>
              )}
            </>
          )}
          <label className="ops-wide">
            Source or evidence reference
            <input
              value={r.source}
              onChange={(e) => set({ ...r, source: e.target.value })}
            />
          </label>
          <label className="ops-wide">
            Notes and next action
            <textarea
              value={r.note}
              onChange={(e) => set({ ...r, note: e.target.value })}
            />
          </label>
        </div>
        <datalist id="ops-invoices">
          {invoices
            .filter((i) => i.client === r.scope)
            .map((i, n) => (
              <option value={i.number} key={n} />
            ))}
        </datalist>
        <datalist id="ops-companies">
          {companies.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </datalist>
        <datalist id="ops-crews">
          {crews.map((s, n) => (
            <option key={n}>{s}</option>
          ))}
        </datalist>
        <datalist id="ops-orders">
          {orders.map((s, n) => (
            <option key={n}>{s}</option>
          ))}
        </datalist>
        {error && <p role="alert">{error}</p>}
        <div className="ops-bar">
          <button className="ops-primary" disabled={busy}>
            Save record
          </button>
          {r.kind === "allocation" && entries.some((e) => e.id === r.id) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("Remove this allocation from the deposit?"))
                  void doSave(() => onRemove(r.id));
              }}
            >
              Remove allocation
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
