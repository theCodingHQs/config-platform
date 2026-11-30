/**
 * Files picked, dropped or pasted for the next question: each uploads at once (so sending is
 * quick), shows a preview while waiting, and says plainly when it can't be used.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ASSISTANT_FILE_LIMITS, type AssistantAttachment } from "@config-platform/schema";
import { uploadAssistantFile } from "./assistant-files-api";

export interface PendingFile {
  key: string;
  name: string;
  size: number;
  /** A local preview for pictures */
  preview?: string;
  status: "uploading" | "ready" | "failed";
  attachment?: AssistantAttachment;
  error?: string;
}

/** The upload limit of the server for any one file */
const MAX_UPLOAD = 10 * 1024 * 1024;
let counter = 0;

export function usePendingFiles(chatId: string, upload = uploadAssistantFile) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const previews = useRef(new Set<string>());

  const update = (key: string, change: Partial<PendingFile>) => {
    // A file removed (or the chat changed) before its upload finished stays gone
    if (!current.current.some((f) => f.key === key)) return;
    const next = current.current.map((f) => (f.key === key ? { ...f, ...change } : f));
    current.current = next;
    setFiles(next);
  };
  const forget = (f: PendingFile) => {
    if (f.preview) {
      URL.revokeObjectURL(f.preview);
      previews.current.delete(f.preview);
    }
  };

  /** The files now (state updates may lag behind several adds in a row) */
  const current = useRef<PendingFile[]>([]);
  const replace = (next: PendingFile[]) => {
    current.current = next;
    setFiles(next);
  };

  const add = useCallback(
    (picked: File[]) => {
      const room = ASSISTANT_FILE_LIMITS.perMessage - current.current.length;
      setNotice(picked.length > room ? `Up to ${ASSISTANT_FILE_LIMITS.perMessage} files per question.` : null);
      const added = picked.slice(0, Math.max(room, 0)).map((file) => {
        const key = `f${++counter}`;
        const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
        if (preview) previews.current.add(preview);
        const name = file.name || "pasted image";
        const entry: PendingFile =
          file.size > MAX_UPLOAD
            ? { key, name, size: file.size, preview, status: "failed", error: "Files can be up to 10 MB" }
            : { key, name, size: file.size, preview, status: "uploading" };
        return { entry, file };
      });
      replace([...current.current, ...added.map((a) => a.entry)]);
      for (const { entry, file } of added) {
        if (entry.status !== "uploading") continue;
        upload(chatId, file).then(
          (attachment) => update(entry.key, { status: "ready", attachment }),
          (err) => update(entry.key, { status: "failed", error: err instanceof Error ? err.message : "Couldn't attach it" }),
        );
      }
    },
    [chatId, upload],
  );

  const remove = useCallback((key: string) => {
    const gone = current.current.find((f) => f.key === key);
    if (gone) forget(gone);
    replace(current.current.filter((f) => f.key !== key));
  }, []);

  /** After sending, or for another chat: the composer starts empty again */
  const clear = useCallback(() => {
    current.current.forEach(forget);
    replace([]);
    setNotice(null);
  }, []);

  // Another chat: files picked for this one don't carry over
  useEffect(() => clear(), [chatId, clear]);
  useEffect(() => () => previews.current.forEach((p) => URL.revokeObjectURL(p)), []);

  return {
    files,
    notice,
    add,
    remove,
    clear,
    uploading: files.some((f) => f.status === "uploading"),
    ready: files.flatMap((f) => (f.status === "ready" && f.attachment ? [f.attachment] : [])),
  };
}

export type PendingFiles = ReturnType<typeof usePendingFiles>;
