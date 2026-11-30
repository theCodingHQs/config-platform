/**
 * An answer's text with the little formatting AI models use: paragraphs, "- " or "1. " lists,
 * **bold** and `names`. Everything else shows as plain text (never as HTML).
 */
import React from "react";

function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;

type Block = { kind: "p"; text: string } | { kind: "ul" | "ol"; items: string[] };

/** Lines → paragraphs and lists */
export function answerBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^#{1,6}\s+/, "");
    if (BULLET.test(line)) {
      const kind = /^\s*\d/.test(line) ? "ol" : "ul";
      const last = blocks.at(-1);
      const item = line.replace(BULLET, "");
      if (last?.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else if (line.trim()) {
      blocks.push({ kind: "p", text: line });
    }
  }
  return blocks;
}

export function AnswerText({ text }: Readonly<{ text: string }>) {
  return (
    <div className="assistant-answer">
      {answerBlocks(text).map((block, i) => {
        if (block.kind === "p") return <p key={i}>{inline(block.text)}</p>;
        const items = block.items.map((item, j) => <li key={j}>{inline(item)}</li>);
        return block.kind === "ol" ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
      })}
    </div>
  );
}
