/**
 * Changes the assistant wants to make, shown before anything happens: what each one does (deletes
 * and lost access in red), the exact requests for those who want to check, and Apply / Don't
 * apply. Afterwards it shows what became of each change.
 */
import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Loader2, Wand2, X } from "lucide-react";
import type { ProposalState } from "./use-assistant-chat";

const STATUS: Record<string, { text: string; tone: string }> = {
  approved: { text: "Applying…", tone: "busy" },
  declined: { text: "Not applied", tone: "muted" },
  expired: { text: "Not applied (not answered in time)", tone: "muted" },
  applied: { text: "Applied", tone: "success" },
  failed: { text: "Not everything worked", tone: "danger" },
};

function Marker({ index, ok, danger }: Readonly<{ index: number; ok?: boolean; danger: boolean }>) {
  if (ok === true) return <span className="asst-step-no is-done"><Check size={12} aria-label="Done" /></span>;
  if (ok === false) return <span className="asst-step-no is-failed"><X size={12} aria-label="Failed" /></span>;
  if (danger) return <span className="asst-step-no is-danger"><AlertTriangle size={11} aria-label="Deletes or takes away access" /></span>;
  return <span className="asst-step-no">{index + 1}</span>;
}

export function ProposalCard({ state, onAnswer }: Readonly<{ state: ProposalState; onAnswer: (apply: boolean) => void }>) {
  const { proposal, status, results, sending, error } = state;
  const [details, setDetails] = useState(false);
  const waiting = status === "pending";
  const count = proposal.changes.length;
  const dangers = proposal.changes.filter((c) => c.danger).length;
  const outcome = STATUS[status];

  return (
    <section className={`asst-proposal is-${status}`} aria-label={`Proposed changes: ${proposal.title}`}>
      <header className="asst-proposal-head">
        <span className="asst-proposal-icon" aria-hidden="true">
          <Wand2 size={15} />
        </span>
        <div>
          <strong>{proposal.title}</strong>
          <span>
            {count} {count === 1 ? "change" : "changes"} · {waiting ? "waiting for you" : outcome?.text}
          </span>
        </div>
      </header>
      <ol className="asst-proposal-list">
        {proposal.changes.map((change, i) => {
          const result = results?.[i];
          return (
            <li key={`${i}-${change.path}`} className={change.danger ? "is-danger" : undefined}>
              <Marker index={i} ok={result?.ok} danger={change.danger} />
              <div>
                <span className="asst-proposal-action">{change.action}</span>
                <span className="asst-proposal-summary">{change.summary}</span>
                {result && !result.ok && result.message && <span className="asst-proposal-message">{result.message}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" className="asst-proposal-toggle" onClick={() => setDetails((d) => !d)} aria-expanded={details}>
        {details ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Details
      </button>
      {details && (
        <pre className="asst-proposal-details">
          {proposal.changes.map((c, i) => `${i + 1}. ${c.method} ${c.path}${c.body === undefined ? "" : `\n${JSON.stringify(c.body, null, 2)}`}`).join("\n\n")}
        </pre>
      )}
      {waiting ? (
        <div className="asst-proposal-actions">
          <button type="button" className="asst-btn asst-btn-primary" disabled={sending} onClick={() => onAnswer(true)}>
            {sending ? <Loader2 size={14} className="asst-spin" /> : <Check size={14} />} Apply {count === 1 ? "change" : "changes"}
          </button>
          <button type="button" className="asst-btn asst-btn-ghost" disabled={sending} onClick={() => onAnswer(false)}>
            Don't apply
          </button>
          {dangers > 0 && (
            <span className="asst-proposal-warning">
              {dangers === 1 ? "One change deletes something or takes away access." : `${dangers} changes delete something or take away access.`}
            </span>
          )}
        </div>
      ) : (
        <div className={`asst-proposal-status is-${outcome?.tone ?? "muted"}`} role="status">
          {status === "approved" && <Loader2 size={13} className="asst-spin" />}
          {outcome?.text}
        </div>
      )}
      {error && (
        <div className="asst-error" role="alert">
          {error}
        </div>
      )}
    </section>
  );
}
