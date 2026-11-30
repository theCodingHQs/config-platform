/**
 * The conversation, or a welcome with ideas to start from. It follows the answer while it is
 * written, unless the person has scrolled up to read.
 */
import React, { useEffect, useRef } from "react";
import { BarChart3, Database, FileSpreadsheet, SearchCheck } from "lucide-react";
import type { ChatTurn } from "./use-assistant-chat";
import { AssistantMark, TurnView, type AnswerProposal } from "./TurnView";

export const SUGGESTIONS = [
  { icon: SearchCheck, title: "Review my workspace", prompt: "Review my workspace and suggest improvements" },
  { icon: Database, title: "Build a tracker", prompt: "Create an entity to track equipment, with a page to manage it" },
  { icon: FileSpreadsheet, title: "Make an Excel report", prompt: "Make an Excel report of the records in one of our entities" },
  { icon: BarChart3, title: "Ask about the data", prompt: "How many records does each entity have?" },
];

function Welcome({ onSuggest }: Readonly<{ onSuggest: (prompt: string) => void }>) {
  return (
    <div className="asst-welcome">
      <AssistantMark size="lg" />
      <h2>What shall we build today?</h2>
      <p>Ask about your workspace or describe what you need. You see every change first; nothing changes until you apply it.</p>
      <div className="asst-suggestions">
        {SUGGESTIONS.map(({ icon: Icon, title, prompt }) => (
          <button key={title} type="button" className="asst-suggestion" onClick={() => onSuggest(prompt)} aria-label={prompt}>
            <Icon size={17} aria-hidden="true" />
            <strong>{title}</strong>
            <span>{prompt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Conversation({ turns, onAnswer, onSuggest }: Readonly<{ turns: ChatTurn[]; onAnswer: AnswerProposal; onSuggest: (prompt: string) => void }>) {
  const scroller = useRef<HTMLDivElement>(null);
  /** Whether the view is at the bottom, so new text should stay in sight */
  const following = useRef(true);
  const count = useRef(turns.length);

  useEffect(() => {
    // A new question (or another chat): go to the end
    if (turns.length !== count.current) following.current = true;
    count.current = turns.length;
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [turns]);

  return (
    <div
      className="asst-scroll"
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      <div className="asst-column">
        {turns.length === 0 ? (
          <Welcome onSuggest={onSuggest} />
        ) : (
          turns.map((turn, i) => <TurnView key={`${i}-${turn.role}`} turn={turn} onAnswer={onAnswer} />)
        )}
      </div>
    </div>
  );
}
