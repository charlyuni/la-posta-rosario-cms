import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

// Cliente con la service role key: saltea RLS. Solo para código de servidor
// que corre sin sesión de usuario (webhooks de Meta y de la base, cron).
// Nunca importarlo desde un componente "use client".
let cached: SupabaseClient | null = null;

export function createAdminClient(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY (o NEXT_PUBLIC_SUPABASE_URL) en las variables de entorno del panel.");
  }
  cached = createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}
