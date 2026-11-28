/**
 * Shared symbols in Studio → Visuals: cards in the list, and a read-only page for one, from which
 * sharing can be stopped.
 */
import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { sharedItemId, sharedRef, type Visual } from "@config-platform/schema";
import { SharedBadges, StopSharingButton } from "../../library/SharedControls";
import { useSharedChange, useSharedItems } from "../../library/use-shared";
import { useStatusNotify } from "../../context/app-bar-context";
import { visualKey } from "../../visuals/visuals-api";
import { SymbolCard } from "./BuiltinSymbols";
import { SymbolPreview, muted } from "./SymbolPreview";

/** A refusal to stop sharing goes to the status bar, like other actions' results */
function useSymbolSharedChange() {
  const notify = useStatusNotify();
  return useSharedChange((message) => notify("error", message));
}

export function SharedSymbolCards({ grid }: { grid: React.CSSProperties }) {
  const { data = [] } = useSharedItems("symbol");
  if (!data.length) {
    return (
      <p style={{ ...muted, margin: 0 }}>
        None yet. Open one of your symbols and choose Share to publish it for everyone in the workspace to place.
      </p>
    );
  }
  return (
    <ul style={grid}>
      {data.map((s) => (
        <li key={s.id} className="card" style={{ padding: "var(--space-3)" }}>
          <SymbolCard to={`/studio/visuals/${sharedRef(s.id)}`} thumbId={sharedRef(s.id)} name={s.name} description={s.description} badges={<SharedBadges item={s} />} />
        </li>
      ))}
    </ul>
  );
}

export function SharedSymbolView({ visual }: { visual: Visual }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data = [] } = useSharedItems("symbol");
  const change = useSymbolSharedChange();
  const item = data.find((s) => s.id === sharedItemId(visual.id));
  return (
    <>
      <SymbolPreview
        visual={visual}
        badges={item && <SharedBadges item={item} />}
        about={
          <>
            {item?.description ? `${item.description}. ` : ""}
            A shared symbol, release {visual.version}. It can't be changed here; edit the symbol it was shared from and share it again to publish a new release. Place it
            from the Symbols palette, or make your own copy to change it.
          </>
        }
        actions={
          item && (
            <StopSharingButton
              item={item}
              change={change}
              onStopped={() => {
                queryClient.removeQueries({ queryKey: visualKey(visual.id) });
                navigate("/studio/visuals");
              }}
            />
          )
        }
      />
    </>
  );
}
