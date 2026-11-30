/**
 * Where the person writes: grows with the text, Enter sends, Shift+Enter starts a new line, and
 * the send button becomes Stop while an answer is written. Files can be attached with the clip,
 * pasted (a screenshot with Ctrl+V) or dropped on the assistant; they upload straight away.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Paperclip, Square } from "lucide-react";
import { ASSISTANT_FILE_ACCEPT, type AssistantAttachment } from "@config-platform/schema";
import { PendingChips } from "./AttachmentChips";
import type { PendingFiles } from "./use-pending-files";

/** Tallest the box grows before it scrolls (pixels) */
const MAX_HEIGHT = 220;

interface Props {
  busy: boolean;
  files: PendingFiles;
  onSend(text: string, attachments: AssistantAttachment[]): void;
  onStop(): void;
  focusKey: string;
  note?: React.ReactNode;
}

export function Composer({ busy, files, onSend, onStop, focusKey, note }: Readonly<Props>) {
  const [draft, setDraft] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Focus when the panel opens or another chat is shown
  useEffect(() => box.current?.focus(), [focusKey]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [draft]);

  const canSend = !busy && !files.uploading && (draft.trim() !== "" || files.ready.length > 0);
  const submit = () => {
    if (!canSend) return;
    onSend(draft, files.ready);
    setDraft("");
    files.clear();
  };

  return (
    <form
      className="asst-composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="asst-composer-box">
        <PendingChips files={files.files} onRemove={files.remove} />
        <div className="asst-composer-row">
          <button type="button" className="asst-attach" onClick={() => picker.current?.click()} title="Attach files: pictures, PDFs, Excel, CSV or text" aria-label="Attach files">
            <Paperclip size={17} />
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            accept={ASSISTANT_FILE_ACCEPT}
            hidden
            aria-label="Choose files to attach"
            onChange={(e) => {
              files.add(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <textarea
            ref={box}
            value={draft}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            onPaste={(e) => {
              // A pasted screenshot or copied file becomes an attachment
              const pasted = Array.from(e.clipboardData.files);
              if (!pasted.length) return;
              if (!e.clipboardData.types.includes("text/plain")) e.preventDefault();
              files.add(pasted);
            }}
            placeholder="Ask anything, or describe what to build…"
            aria-label="Your question"
          />
          {busy ? (
            <button type="button" className="asst-send is-stop" onClick={onStop} title="Stop the answer" aria-label="Stop">
              <Square size={13} />
            </button>
          ) : (
            <button type="submit" className="asst-send" disabled={!canSend} title={files.uploading ? "Wait for the files to attach" : "Send (Enter)"} aria-label="Send">
              <ArrowUp size={17} />
            </button>
          )}
        </div>
      </div>
      <p className="asst-composer-note">{files.notice ?? note ?? "Attach or paste pictures, PDFs and sheets. Changes wait for your Apply."}</p>
    </form>
  );
}
