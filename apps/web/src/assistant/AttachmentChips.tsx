/**
 * Attached files as chips: pictures as thumbnails, other files with an icon, name and size. In
 * the composer they show their upload and can be removed; in a question they open the file.
 */
import React from "react";
import { AlertCircle, FileSpreadsheet, FileText, Loader2, X } from "lucide-react";
import type { AssistantAttachment } from "@config-platform/schema";
import { assistantFileUrl } from "./assistant-files-api";
import type { PendingFile } from "./use-pending-files";

/** "820 KB", "2.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Icon({ name }: Readonly<{ name: string }>) {
  return /\.(xlsx|csv)$/i.test(name) ? <FileSpreadsheet size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />;
}

/** The files waiting in the composer */
export function PendingChips({ files, onRemove }: Readonly<{ files: PendingFile[]; onRemove: (key: string) => void }>) {
  if (!files.length) return null;
  return (
    <ul className="asst-chips" aria-label="Files to send">
      {files.map((f) => (
        <li key={f.key} className={`asst-chip-file is-${f.status}`} title={f.error ?? f.attachment?.note ?? f.name}>
          {f.preview ? <img src={f.preview} alt="" className="asst-chip-thumb" /> : <Icon name={f.name} />}
          <span className="asst-chip-text">
            <span className="asst-chip-name">{f.name}</span>
            <span className="asst-chip-meta">
              {f.status === "uploading" && (
                <>
                  <Loader2 size={11} className="asst-spin" aria-hidden="true" /> Attaching…
                </>
              )}
              {f.status === "failed" && (
                <>
                  <AlertCircle size={11} aria-hidden="true" /> {f.error}
                </>
              )}
              {f.status === "ready" && (f.attachment?.note ?? fileSize(f.size))}
            </span>
          </span>
          <button type="button" className="asst-chip-remove" onClick={() => onRemove(f.key)} aria-label={`Remove ${f.name}`} title="Remove">
            <X size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The files that came with a question */
export function SentChips({ attachments }: Readonly<{ attachments: AssistantAttachment[] }>) {
  return (
    <ul className="asst-chips is-sent" aria-label="Attached files">
      {attachments.map((a) =>
        a.kind === "image" ? (
          <li key={a.id}>
            <a href={assistantFileUrl(a.id)} target="_blank" rel="noreferrer" className="asst-sent-image" title={a.name}>
              <img src={assistantFileUrl(a.id)} alt={a.name} loading="lazy" />
            </a>
          </li>
        ) : (
          <li key={a.id}>
            <a href={assistantFileUrl(a.id)} target="_blank" rel="noreferrer" className="asst-chip-file is-ready" title={a.note ?? a.name}>
              <Icon name={a.name} />
              <span className="asst-chip-text">
                <span className="asst-chip-name">{a.name}</span>
                <span className="asst-chip-meta">{a.note ?? fileSize(a.size)}</span>
              </span>
            </a>
          </li>
        ),
      )}
    </ul>
  );
}
