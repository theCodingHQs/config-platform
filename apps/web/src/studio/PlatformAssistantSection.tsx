/**
 * Platform setup → Studio assistant: switch the assistant on for every workspace with this
 * server's own Claude account, say plainly what is sent to Anthropic, cap what each workspace may
 * spend a month, and show what they spent so far.
 */
import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, Info } from "lucide-react";
import type { AssistantBrain, PlatformSettingsView } from "@config-platform/schema";
import { fetchAssistantStatus, fetchAssistantUsage } from "../assistant/assistant-api";
import { ASSISTANT_STATUS_KEY } from "../assistant/AssistantButton";
import { hint, label, LockedByServer, RadioCard, Section, useSave } from "./platform-setup-parts";

const USAGE_KEY = ["assistant-usage"];
const money = (n: number) => `$${n.toFixed(2)}`;

/** Whether Claude answers right now with the saved key (checked by the server) */
function BrainCheck() {
  const { data: status, isFetching } = useQuery({ queryKey: ASSISTANT_STATUS_KEY, queryFn: fetchAssistantStatus, retry: false });
  if (isFetching && !status) return <p style={hint}>Checking the Claude key…</p>;
  if (!status?.available) return null;
  if (status.problem) {
    return (
      <p role="alert" style={{ margin: 0, fontSize: "var(--font-size-sm)", color: "var(--danger)" }}>
        {status.problem}
      </p>
    );
  }
  return (
    <p style={{ margin: 0, fontSize: "var(--font-size-sm)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
      <CheckCircle2 size="1.1em" style={{ color: "var(--success)" }} /> Claude is ready: Studio users see the Assistant button at the top.
    </p>
  );
}

/** What each workspace spent this month, most first */
function UsageThisMonth() {
  const { data: rows = [] } = useQuery({ queryKey: USAGE_KEY, queryFn: fetchAssistantUsage });
  if (!rows.length) return <p style={hint}>No questions asked this month yet.</p>;
  const cell: React.CSSProperties = { padding: "var(--space-1) var(--space-2)", borderBottom: "var(--border-width) solid var(--border)", textAlign: "left" };
  return (
    <div>
      <span style={label}>This month (estimated cost)</span>
      <table style={{ borderCollapse: "collapse", fontSize: "var(--font-size-sm)", width: "100%" }}>
        <thead>
          <tr>
            <th style={cell}>Workspace</th>
            <th style={{ ...cell, textAlign: "right" }}>Questions</th>
            <th style={{ ...cell, textAlign: "right" }}>Cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.tenantId}>
              <td style={cell}>{r.workspace}</td>
              <td style={{ ...cell, textAlign: "right" }}>{r.questions}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(r.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={hint}>Worked out from Claude's token counts and list prices; Anthropic's invoice is the exact amount.</p>
    </div>
  );
}

function DataNotice() {
  return (
    <p role="note" style={{ margin: 0, display: "flex", gap: "var(--space-2)", alignItems: "flex-start", fontSize: "var(--font-size-sm)", padding: "var(--space-2) var(--space-3)", background: "var(--surface-subtle)", borderRadius: "var(--radius-control)" }}>
      <Info size="1.1em" style={{ flexShrink: 0, marginTop: "0.1em", color: "var(--text-muted)" }} />
      <span>
        When someone asks a question, the question, any files they attach, and what the assistant looks up to answer it (entity and field names,
        counts and totals, and some records) are sent to Anthropic, which runs Claude. Under Anthropic's commercial terms, data sent through the API isn't used to train
        their models. Make sure this fits your agreements before switching it on.
      </span>
    </p>
  );
}

export function PlatformAssistantSection({ view }: Readonly<{ view: PlatformSettingsView }>) {
  const a = view.assistant;
  const locked = a.source === "env";
  const queryClient = useQueryClient();
  const save = useSave(() => void queryClient.invalidateQueries({ queryKey: ASSISTANT_STATUS_KEY }));
  const [brain, setBrain] = useState<AssistantBrain>(a.brain);
  const [apiKey, setApiKey] = useState("");
  const [limit, setLimit] = useState(String(a.monthlyLimitUsd));
  useEffect(() => {
    setBrain(a.brain);
    setApiKey("");
    setLimit(String(a.monthlyLimitUsd));
  }, [a]);

  const limitNumber = Number(limit);
  const changed = brain !== a.brain || apiKey !== "" || (brain === "claude" && limitNumber !== a.monthlyLimitUsd);

  return (
    <Section
      icon={<Bot size="1em" />}
      title="Studio assistant"
      intro="A chat panel in Studio that answers questions about the app and each workspace's own data, using Claude by Anthropic. It looks things up with the person's own permissions and doesn't change anything."
    >
      {locked ? (
        <>
          <LockedByServer what="ASSISTANT_BRAIN" />
          <p style={{ margin: 0, fontSize: "var(--font-size-sm)" }}>
            {a.brain === "claude" ? (
              <>
                Using Claude{a.hasApiKey ? "" : ", but no API key is set"}. Each workspace may spend up to{" "}
                <strong>{a.monthlyLimitUsd > 0 ? `${money(a.monthlyLimitUsd)} a month` : "any amount"}</strong>.
              </>
            ) : (
              "The assistant is off."
            )}
          </p>
        </>
      ) : (
        <>
          <div role="radiogroup" aria-label="Studio assistant" style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <RadioCard name="assistant" checked={brain === "off"} onChange={() => setBrain("off")} title="Off" body="No assistant in Studio." />
            <RadioCard
              name="assistant"
              checked={brain === "claude"}
              onChange={() => setBrain("claude")}
              title="Claude"
              body="Answers with Claude Opus 5.5 on your own Claude account: create an API key at platform.claude.com and add credit there. A question usually costs a few cents."
            />
          </div>
          {brain === "claude" && (
            <>
              <DataNotice />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))", gap: "var(--space-3)" }}>
                <div>
                  <label style={label} htmlFor="ps-assistant-key">Claude API key</label>
                  <input
                    id="ps-assistant-key"
                    type="password"
                    className="form-input"
                    value={apiKey}
                    autoComplete="off"
                    placeholder={a.hasApiKey ? "Saved (type to replace)" : "sk-ant-…"}
                    onChange={(ev) => setApiKey(ev.target.value)}
                  />
                  <p style={hint}>Stored encrypted and never shown again.</p>
                </div>
                <div>
                  <label style={label} htmlFor="ps-assistant-limit">Monthly limit per workspace (US $)</label>
                  <input id="ps-assistant-limit" type="number" min={0} step={1} className="form-input" value={limit} onChange={(ev) => setLimit(ev.target.value)} />
                  <p style={hint}>The assistant stops answering in a workspace that reaches it, until next month. 0 = no limit.</p>
                </div>
              </div>
            </>
          )}
          <div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!changed || save.isPending}
              onClick={() =>
                save.mutate({
                  assistant: { brain, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), monthlyLimitUsd: Number.isFinite(limitNumber) ? limitNumber : a.monthlyLimitUsd },
                })
              }
            >
              {save.isPending ? "Saving…" : "Save assistant"}
            </button>
          </div>
        </>
      )}
      {a.brain === "claude" && !changed && <BrainCheck />}
      {a.brain === "claude" && <UsageThisMonth />}
    </Section>
  );
}
