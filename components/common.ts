import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "./components";
import type { Data, Row } from "./lib";

export interface User { id: number; name: string; email: string; role: string; mustChangePassword: boolean }
export interface ViewProps {
  data: Data;
  fileUrls: Record<string, string>;
  token: string;
  user: User;
  go: (view: string) => void;
}

export function useAction<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
  successMessage?: string,
  onSuccess?: (result: TResult) => void,
) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["state"] });
      if (successMessage) notify(successMessage);
      onSuccess?.(result);
    },
    onError: (error: unknown) => {
      notify(error instanceof Error ? error.message : "Não foi possível concluir a operação.", "error");
    },
  });
}

export const productOf = (data: Data, id: unknown): Row | undefined =>
  (data.products ?? []).find((p) => p.id === id);
export const customerOf = (data: Data, id: unknown): Row | undefined =>
  (data.customers ?? []).find((c) => c.id === id);
export const variantsOf = (data: Data, productId: unknown): Row[] =>
  (data.variants ?? []).filter((v) => v.product_id === productId);
export const stockTotal = (data: Data, productId: unknown): number =>
  variantsOf(data, productId).reduce((sum, v) => sum + (typeof v.quantity === "number" ? v.quantity : 0), 0);
