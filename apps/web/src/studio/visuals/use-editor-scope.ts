/**
 * The live values a part of the editor draws with: only the tags `watched` uses (the drawing and
 * its symbols for the canvas, the selected shape for the inspector), plus a symbol's input
 * defaults while a symbol is edited. Each part subscribes on its own, so live data re-renders the
 * canvas and the inspector, never the whole editor, and other tags updating don't re-render them.
 */
import { useMemo } from "react";
import type { ExpressionScope } from "@config-platform/schema";
import { useLiveScope } from "../../live/use-live";

export function useEditorScope(watched: unknown, inputs: Record<string, unknown> | undefined): ExpressionScope {
  const live = useLiveScope(watched);
  return useMemo(() => (inputs ? { ...live, inputs } : live), [live, inputs]);
}
