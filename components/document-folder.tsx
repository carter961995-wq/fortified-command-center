"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Editor, { emptyEntry } from "./operations-editor";
import { documentState, type Entry } from "../lib/operations";

type Props = {
  owner: string;
  name: string;
  revision: number;
  documents: Entry[];
  today: string;
  local: boolean;
};
export default function DocumentFolder({
  owner,
  name,
  revision,
  documents,
  today,
  local,
}: Props) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [notice, setNotice] = useState("");
  const openedAt = useRef(revision);
  const router = useRouter();
  function edit(record: Entry) {
    openedAt.current = revision;
    setNotice("");
    setEntry({ ...record, scope: name, parent: owner });
  }
  async function save(record: Entry, attachment?: File) {
    const data = { action: "save", revision: openedAt.current, entry: record };
    const form = new FormData();
    if (attachment) {
      form.set("record", JSON.stringify(data));
      form.set("file", attachment);
    }
    const response = await fetch("/api/operations", {
      method: "POST",
      headers: attachment ? undefined : { "Content-Type": "application/json" },
      body: attachment ? form : JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok)
      throw Error(result.error || "Could not save the document.");
    setNotice("Document saved.");
    router.refresh();
  }
  return (
    <div className="ops">
      <details open className="ops-group">
        <summary className="cursor-pointer text-lg font-bold">
          W-9 and compliance documents ({documents.length})
        </summary>
        <div className="ops-bar">
          <button type="button" onClick={() => edit(emptyEntry("document"))}>
            Add document
          </button>
        </div>
        {documents.length === 0 && <p>No documents on file for {name}.</p>}
        {documents.map((doc) => (
          <article key={doc.id} className="border-t py-3">
            <div className="ops-bar">
              <strong>{doc.label}</strong>
              <button onClick={() => edit(doc)}>Edit document</button>
            </div>
            <p>
              {documentState(doc, today)}
              {doc.date && " · Expires " + doc.date}
            </p>
            {doc.note && <p className="whitespace-pre-line">{doc.note}</p>}
            <div className="flex flex-wrap gap-4">
              {doc.fileUrl && (
                <a
                  className="underline"
                  href={doc.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open {doc.label}
                </a>
              )}
              {/^https?:\/\/\S+$/i.test(doc.source) ? (
                <a
                  className="underline"
                  href={doc.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  Source record
                </a>
              ) : (
                doc.source && <small>{doc.source}</small>
              )}
            </div>
          </article>
        ))}
        {notice && <p role="status">{notice}</p>}
      </details>
      {entry && (
        <Editor
          initial={entry}
          entries={documents}
          companies={[]}
          crews={[]}
          orders={[]}
          invoices={[]}
          documentOwner={name}
          allowFile={local}
          onSave={save}
          onClose={() => setEntry(null)}
          onRemove={async () => {}}
        />
      )}
    </div>
  );
}
