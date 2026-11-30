/** Building blocks shared by the sections of Studio → Platform (Platform setup). */
import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { PlatformSettingsInputSchema, type PlatformSettingsInput } from "@config-platform/schema";
import { updatePlatformSettings } from "../api/client";
import { useStatusNotify } from "../context/app-bar-context";

export const PLATFORM_KEY = ["platform-settings"];

export const label: React.CSSProperties = { display: "block", fontSize: "var(--font-size-sm)", fontWeight: 600, marginBottom: "var(--space-1)" };
export const hint: React.CSSProperties = { margin: "var(--space-1) 0 0", fontSize: "var(--font-size-xs)", color: "var(--text-muted)" };

export function Section({ icon, title, intro, children }: Readonly<{ icon: React.ReactNode; title: string; intro: React.ReactNode; children: React.ReactNode }>) {
  return (
    <section
      style={{
        border: "var(--border-width) solid var(--border)",
        borderRadius: "var(--radius-surface)",
        background: "var(--surface)",
        padding: "var(--space-5)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-4)",
      }}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: "var(--font-size-lg)", fontWeight: 600, display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          {icon} {title}
        </h2>
        <p style={{ margin: "var(--space-1) 0 0", fontSize: "var(--font-size-sm)", color: "var(--text-muted)" }}>{intro}</p>
      </div>
      {/* The card spans the screen like the other Studio screens; its form stays a readable width */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", maxWidth: "52rem" }}>{children}</div>
    </section>
  );
}

/** Shown instead of a control when the server's configuration sets the value */
export function LockedByServer({ what }: Readonly<{ what: string }>) {
  return (
    <p role="note" style={{ margin: 0, display: "flex", gap: "var(--space-2)", alignItems: "flex-start", fontSize: "var(--font-size-sm)", padding: "var(--space-2) var(--space-3)", background: "var(--surface-subtle)", borderRadius: "var(--radius-control)" }}>
      <Lock size="1.1em" style={{ flexShrink: 0, marginTop: "0.1em", color: "var(--text-muted)" }} />
      <span>
        Set by the server's configuration ({what}), which takes priority over this screen. Change it where the server is hosted, or
        remove it there to manage it here.
      </span>
    </p>
  );
}

export function RadioCard({
  name,
  checked,
  disabled,
  onChange,
  title,
  body,
}: Readonly<{ name: string; checked: boolean; disabled?: boolean; onChange: () => void; title: string; body: React.ReactNode }>) {
  return (
    <label
      style={{
        display: "flex",
        gap: "var(--space-3)",
        alignItems: "flex-start",
        padding: "var(--space-3) var(--space-4)",
        border: `var(--border-width) solid ${checked ? "var(--accent)" : "var(--border)"}`,
        borderRadius: "var(--radius-surface)",
        background: checked ? "var(--accent-subtle)" : "var(--surface)",
        cursor: disabled ? "default" : "pointer",
      }}
    >
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onChange} style={{ marginTop: "0.2em" }} />
      <span>
        <span style={{ display: "block", fontWeight: 600 }}>{title}</span>
        <span style={{ display: "block", fontSize: "var(--font-size-sm)", color: "var(--text-muted)", marginTop: "var(--space-1)" }}>{body}</span>
      </span>
    </label>
  );
}

/** Saves part of Platform setup and shows the result in the status bar */
export function useSave(onSaved?: () => void) {
  const queryClient = useQueryClient();
  const notify = useStatusNotify();
  return useMutation({
    mutationFn: (input: PlatformSettingsInput) => {
      const parsed = PlatformSettingsInputSchema.safeParse(input);
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join("; "));
      return updatePlatformSettings(parsed.data);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(PLATFORM_KEY, next);
      notify("success", "Platform setup saved.");
      onSaved?.();
    },
    onError: (err: Error) => notify("error", err.message),
  });
}
