/**
 * Draws the visuals the assistant asks to see, out of sight, and sends their pictures back: the
 * app's own drawing code, the symbols (unsaved ones come with the request and are put in the
 * cache first), live values and the theme as the person sees them. One at a time.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { AssistantPreviewRequest, Visual, VisualDefinition } from "@config-platform/schema";
import { VisualScene } from "../../visuals/VisualScene";
import { useSymbols } from "../../visuals/use-symbols";
import { useLiveScope } from "../../live/use-live";
import { visualKey } from "../../visuals/visuals-api";
import { svgToPng } from "./svg-to-png";
import { sendPreview } from "./preview-api";

/** Longest wait for symbols to load before drawing anyway */
const MAX_WAIT_MS = 8000;
/** A moment for live values and the layout to settle */
const SETTLE_MS = 600;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until nothing is loading (two quiet checks in a row), at most MAX_WAIT_MS */
async function loaded(queryClient: QueryClient): Promise<void> {
  const until = Date.now() + MAX_WAIT_MS;
  let quiet = 0;
  while (Date.now() < until && quiet < 2) {
    await sleep(100);
    quiet = queryClient.isFetching() === 0 ? quiet + 1 : 0;
  }
}

/** Unsaved symbols of a request, as saved visuals in the cache, so the drawing finds them by their ref */
export function seedSymbols(queryClient: QueryClient, request: AssistantPreviewRequest): void {
  for (const s of request.symbols) {
    const definition = s.definition as VisualDefinition;
    const visual: Visual = { id: s.ref, name: s.ref, kind: "symbol", definition, elementCount: definition.nodes.length, version: 0, createdAt: "", updatedAt: "" };
    queryClient.setQueryData(visualKey(s.ref), visual);
  }
}

function PreviewOne({ request, onDone }: { request: AssistantPreviewRequest; onDone: (id: string, picture?: string) => void }) {
  const queryClient = useQueryClient();
  const definition = request.visual.definition as VisualDefinition;
  const symbols = useSymbols(definition);
  const watched = useMemo(() => [definition, ...symbols.values()], [definition, symbols]);
  const live = useLiveScope(watched);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        await loaded(queryClient);
        await sleep(SETTLE_MS);
        if (cancelled) return;
        if (!svgRef.current) throw new Error("the drawing didn't appear");
        const picture = await svgToPng(svgRef.current, definition);
        if (cancelled) return;
        await sendPreview(request.id, { image: picture.dataUrl, ...(picture.note ? { note: picture.note } : {}) });
        onDone(request.id, picture.dataUrl);
      } catch (err) {
        if (cancelled) return;
        await sendPreview(request.id, { error: err instanceof Error ? err.message.slice(0, 400) : "it couldn't be drawn" }).catch(() => undefined);
        onDone(request.id);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // Drawn once per request (the stage gives each request its own key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ width: definition.width, height: definition.height }}>
      <VisualScene definition={definition} scope={live} symbols={symbols} svgRef={svgRef} ariaLabel={request.visual.name} />
    </div>
  );
}

export function PreviewStage({ queue, onDone }: { queue: AssistantPreviewRequest[]; onDone: (id: string, picture?: string) => void }) {
  const current = queue[0];
  if (!current) return null;
  return (
    <div className="asst-preview-stage" aria-hidden="true" data-testid="assistant-preview-stage">
      <PreviewOne key={current.id} request={current} onDone={onDone} />
    </div>
  );
}
