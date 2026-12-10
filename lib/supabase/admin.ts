import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

// Cliente con la service role key: saltea RLS. Solo para código de servidor
// que corre sin sesión de usuario (webhooks de Meta y de la base, cron).
// Nunca importarlo desde un componente "use client".
let cached: SupabaseClient | null = null;

export function createAdminClient(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  // La integración Supabase↔Vercel crea SUPABASE_SECRET_KEY; también aceptamos el nombre clásico.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Falta SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY (o NEXT_PUBLIC_SUPABASE_URL) en las variables de entorno del panel.");
  }
  cached = createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

/** Solo para tests: reemplaza el cliente por uno falso. */
export function __usarClienteDePrueba(cliente: unknown): void {
  cached = cliente as SupabaseClient;
}
