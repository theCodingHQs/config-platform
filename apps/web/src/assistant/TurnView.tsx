/**
 * One message: the person's question as a bubble, or the assistant's answer with what it worked
 * through, its text and the changes it proposed, in the order they came.
 */
import React from "react";
import { Sparkles } from "lucide-react";
import type { ChatTurn } from "./use-assistant-chat";
import { AnswerText } from "./AnswerText";
import { ProposalCard } from "./ProposalCard";
import { StepsTrail } from "./StepsTrail";
import { SentChips } from "./AttachmentChips";

export type AnswerProposal = (id: string, apply: boolean) => void;

export function AssistantMark({ size = "md" }: Readonly<{ size?: "sm" | "md" | "lg" }>) {
  const icon = { sm: 13, md: 15, lg: 26 }[size];
  return (
    <span className={`asst-mark asst-mark-${size}`} aria-hidden="true">
      <Sparkles size={icon} />
    </span>
  );
}

export function TurnView({ turn, onAnswer }: Readonly<{ turn: ChatTurn; onAnswer: AnswerProposal }>) {
  if (turn.role === "user") {
    return (
      <div className="asst-msg asst-msg-user">
        <div className="asst-question">
          {turn.attachments?.length ? <SentChips attachments={turn.attachments} /> : null}
          <div className="asst-bubble">{turn.text}</div>
        </div>
      </div>
    );
  }
  const waitingForPerson = Object.values(turn.proposals).some((p) => p.status === "pending");
  const working = Boolean(turn.pending) && !waitingForPerson && turn.parts.at(-1)?.kind !== "text";
  const thinking = turn.pending && !turn.parts.length && !turn.steps.length;
  return (
    <div className="asst-msg asst-msg-bot">
      <AssistantMark size="sm" />
      <div className="asst-msg-body">
        <StepsTrail steps={turn.steps} working={working} />
        {turn.previews?.length ? (
          <ul className="asst-previews" aria-label="Drawings the assistant looked at">
            {turn.previews.map((src, i) => (
              <li key={i}>
                <a href={src} target="_blank" rel="noreferrer" title="Open full size">
                  <img src={src} alt={`Drawing the assistant looked at (${i + 1})`} />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        {thinking && (
          <div className="asst-thinking" aria-live="polite">
            <span className="asst-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="asst-shimmer">Thinking</span>
          </div>
        )}
        {turn.parts.map((part, i) =>
          part.kind === "text" ? (
            <AnswerText key={`text-${i}`} text={part.text} />
          ) : (
            turn.proposals[part.id] && <ProposalCard key={part.id} state={turn.proposals[part.id]} onAnswer={(apply) => onAnswer(part.id, apply)} />
          ),
        )}
        {turn.stopped && <div className="asst-note">Stopped.</div>}
        {turn.error && (
          <div className="asst-error" role="alert">
            {turn.error}
          </div>
        )}
      </div>
    </div>
  );
}
