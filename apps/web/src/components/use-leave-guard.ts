/**
 * Asks before unsaved work is lost: when the tab is closed or reloaded, and when a link inside
 * the app (sidebar, top navigation) is clicked. The app's router can't block navigation itself
 * (it isn't a data router), so link clicks are caught on the document before the router acts on
 * them. Returns `confirmLeave` for an editor's own Back button.
 */
import { useCallback, useEffect, useRef } from "react";

export const LEAVE_MESSAGE = "You have unsaved changes. Leave without saving?";

/** A plain left click on a link to another page of this app (not a new tab or a download) */
function inAppLinkTarget(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const here = window.location.pathname + window.location.search;
  return url.pathname + url.search === here ? null : link;
}

export function useLeaveGuard(dirty: boolean, message: string = LEAVE_MESSAGE): () => boolean {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Capture phase on the document runs before React's handlers, so a cancel stops the router
    const onClick = (e: MouseEvent) => {
      if (!inAppLinkTarget(e) || window.confirm(message)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, message]);

  return useCallback(() => !dirtyRef.current || window.confirm(message), [message]);
}
