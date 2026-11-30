/**
 * What the assistant looked at or did while answering. While it works, the current step shows;
 * afterwards the steps fold into one line that opens on click.
 */
import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight, Loader2 } from "lucide-react";

export function StepsTrail({ steps, working }: Readonly<{ steps: string[]; working: boolean }>) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const current = steps[steps.length - 1];
  return (
    <div className={`asst-steps${working ? " is-working" : ""}`}>
      <button type="button" className="asst-steps-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {working ? <Loader2 size={13} className="asst-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
        <span className={working ? "asst-shimmer" : undefined}>{working ? current : `Worked through ${steps.length} ${steps.length === 1 ? "step" : "steps"}`}</span>
        {open ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
      </button>
      {open && (
        <ol className="asst-steps-list" aria-label="What the assistant looked at">
          {steps.map((step, i) => (
            <li key={`${i}-${step}`}>{step}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
