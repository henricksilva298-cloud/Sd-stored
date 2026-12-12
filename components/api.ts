// Cliente RPC do sistema standalone: chama POST /api/actions no servidor.
// Nenhuma chave do Supabase existe no navegador.
type Api = Record<string, (args?: unknown) => Promise<any>>;

async function call(action: string, args: unknown) {
  const response = await fetch("/api/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args: args ?? {} }),
  });
  const payload = await response.json().catch(() => null) as { result?: unknown; error?: string } | null;
  if (!response.ok) {
    throw new Error(payload?.error || "Não foi possível concluir a operação.");
  }
  return payload?.result;
}

export const api: Api = new Proxy({}, {
  get: (_target, prop) => (args?: unknown) => call(String(prop), args),
});
