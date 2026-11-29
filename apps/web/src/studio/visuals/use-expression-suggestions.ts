/**
 * What formula fields in the visual editor suggest: every live tag (label, unit, connection and
 * value now), the inputs of the symbol being edited, and all the functions bindings can use.
 * Values are read when the list opens, from the socket's latest values: nothing re-renders as
 * they change (watching every tag re-rendered the whole editor on every live message).
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { nestTagValues, type VisualInputDef } from "@config-platform/schema";
import { liveSocketClient } from "../../live/live-socket-client";
import { liveApi, type LiveTagInfo } from "../../live/live-api";
import { COMMON_FUNCTIONS, type SuggestionSources } from "../../components/expression-input/suggestions-context";
import { valueAt, type SuggestEntry } from "../../components/expression-input/suggest";
import { VISUAL_FUNCTION_DOCS } from "../../visuals/visual-functions";

export const useLiveTags = () => useQuery({ queryKey: ["live-tags"], queryFn: liveApi.tags, staleTime: 30_000 }).data ?? [];

export function tagEntries(tags: readonly LiveTagInfo[], live: unknown): SuggestEntry[] {
  return tags.map((t) => ({
    path: `live.${t.tag}`,
    detail: [t.label, t.unit, t.connectionName].filter(Boolean).join(" · "),
    value: valueAt(live, t.tag.split(".")),
  }));
}

export function useExpressionSuggestions(
  tags: readonly LiveTagInfo[],
  inputs: readonly VisualInputDef[] | undefined,
  inputValues: Record<string, unknown> | undefined,
): SuggestionSources {
  return useMemo(
    () => ({
      entries: () => [
        ...tagEntries(tags, nestTagValues(liveSocketClient.getSnapshot().values)),
        ...(inputs ?? []).map((i) => ({ path: `inputs.${i.name}`, detail: `${i.label || i.name} · symbol input`, value: valueAt(inputValues, [i.name]) })),
      ],
      functions: [...VISUAL_FUNCTION_DOCS, ...COMMON_FUNCTIONS],
    }),
    [tags, inputs, inputValues],
  );
}
