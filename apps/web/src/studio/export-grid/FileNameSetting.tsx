/**
 * The grid designer's file name setting: the name a downloaded or emailed export gets. Plain text
 * with optional placeholders, filled in when the file is made; empty means the template's name.
 */
import React, { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import type { GridParameterDefinition } from "@config-platform/schema";

interface Props {
  value: string | undefined;
  templateName: string;
  entityLabel?: string;
  parameters: GridParameterDefinition[];
  onChange: (value: string) => void;
}

/** Names the designer used to fill in by itself; the export treats them as "not set" */
const PLACEHOLDER_NAMES = new Set(["budget_report", "budget_export"]);

/** The setting as a person reads it: older templates kept a quoted literal ("daily_report") */
export function fileNameText(value: string | undefined): string {
  // Not trimmed: it is the input's value, and a space typed at the end must stay
  const raw = value ?? "";
  const quoted = /^\s*"(.*)"\s*$/s.exec(raw);
  const text = quoted ? quoted[1].replace(/""/g, '"') : raw;
  return PLACEHOLDER_NAMES.has(text.trim()) ? "" : text;
}

/** What the file will be called, with today's date and parameter names standing in for their values */
export function previewFileName(text: string, templateName: string, entityLabel = "", now = new Date()): string {
  const iso = now.toISOString();
  const filled = text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr: string) => {
    if (expr === "date") return iso.slice(0, 10);
    if (expr === "month") return iso.slice(0, 7);
    if (expr === "template.name") return templateName;
    if (expr === "entity.label" || expr === "entity.name") return entityLabel;
    const param = /^params\.(\w+)$/.exec(expr);
    return param ? `‹${param[1]}›` : "";
  });
  const name = filled.replace(/[\\/:*?%"<>|]/g, "_").trim() || templateName || "export";
  return /\.xlsx$/i.test(name) ? name : `${name}.xlsx`;
}

export function FileNameSetting({ value, templateName, entityLabel, parameters, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const text = fileNameText(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = previewFileName(text, templateName, entityLabel);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const insert = (placeholder: string) => {
    const input = inputRef.current;
    const at = input?.selectionStart ?? text.length;
    const next = `${text.slice(0, at)}${placeholder}${text.slice(input?.selectionEnd ?? at)}`;
    onChange(next);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(at + placeholder.length, at + placeholder.length);
    });
  };

  const chips: Array<[string, string]> = [
    ["Date", "{{ date }}"],
    ["Month", "{{ month }}"],
    ["Template name", "{{ template.name }}"],
    ...parameters.map((p): [string, string] => [p.label || p.name, `{{ params.${p.name} }}`]),
  ];

  return (
    <div ref={rootRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        data-testid="file-name-button"
        title="File name when exported"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", color: "var(--text-muted)", maxWidth: "18rem" }}
      >
        <FileText size={14} aria-hidden="true" />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "var(--font-size-xs)" }}>{shown}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="File name"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          style={{
            position: "absolute",
            top: "calc(100% + var(--space-1))",
            left: 0,
            zIndex: 1000,
            width: "24rem",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-2)",
            padding: "var(--space-3)",
            backgroundColor: "var(--surface)",
            border: "var(--border-width) solid var(--border)",
            borderRadius: "var(--radius-surface)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)", fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
            File name
            <input
              ref={inputRef}
              autoFocus
              className="input input-sm"
              data-testid="file-name-input"
              value={text}
              placeholder={templateName}
              maxLength={200}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && setOpen(false)}
            />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-1)" }}>
            {chips.map(([label, placeholder]) => (
              <button key={placeholder} type="button" className="btn btn-secondary btn-sm" onClick={() => insert(placeholder)} style={{ fontSize: "var(--font-size-xs)" }}>
                + {label}
              </button>
            ))}
          </div>
          <p style={{ margin: 0, fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>
            Downloads and report emails are named <strong data-testid="file-name-preview">{shown}</strong>
            {text ? "" : " (the template's name)"}. Placeholders are filled in when the file is made.
          </p>
        </div>
      )}
    </div>
  );
}
