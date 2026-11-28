/** "Make my own copy": a symbol (usually a built-in one) copied into the workspace's own symbols */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Visual } from "@config-platform/schema";
import { VISUALS_KEY, visualKey, visualsApi } from "../../visuals/visuals-api";
import { useStatusNotify } from "../../context/app-bar-context";

export function useCopySymbol(onCopied: (copy: Visual) => void) {
  const queryClient = useQueryClient();
  const notify = useStatusNotify();
  return useMutation({
    mutationFn: async (symbolId: string) => visualsApi.copySymbol(await visualsApi.get(symbolId)),
    onSuccess: (saved) => {
      queryClient.setQueryData(visualKey(saved.id), saved);
      queryClient.invalidateQueries({ queryKey: VISUALS_KEY, exact: true });
      notify("success", `Made your own copy: "${saved.name}"`);
      onCopied(saved);
    },
    // Reported in the status bar, like other actions' results
    onError: (err: Error) => notify("error", err.message),
  });
}
