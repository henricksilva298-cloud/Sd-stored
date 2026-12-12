import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Acesso ao Supabase SOMENTE no servidor. A service role nunca vai ao cliente.
let cached: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Variáveis de ambiente do Supabase não configuradas (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  }
  cached ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}
