import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetaConfig, SiteConfig } from "@/lib/types";

export async function loadMetaConfig(supabase: SupabaseClient): Promise<MetaConfig> {
  const { data, error } = await supabase.from("meta_config").select("*").eq("id", 1).single();
  if (error || !data) throw new Error(`No se pudo leer meta_config: ${error?.message ?? "sin fila"}. ¿Corriste la migración 0002?`);
  return data as MetaConfig;
}

export async function loadSiteConfig(supabase: SupabaseClient): Promise<SiteConfig> {
  const { data, error } = await supabase.from("site_config").select("*").eq("id", 1).single();
  if (error || !data) throw new Error(`No se pudo leer site_config: ${error?.message ?? "sin fila"}`);
  return data as SiteConfig;
}

/** URL pública de una nota en el portal. */
export function articleUrl(site: Pick<SiteConfig, "dominio">, categoriaSlug: string | null | undefined, slug: string): string {
  const base =
    process.env.PORTAL_URL?.replace(/\/$/, "") ||
    (site.dominio ? `https://${site.dominio.replace(/^https?:\/\//, "").replace(/\/$/, "")}` : "http://localhost:3000");
  return `${base}/${categoriaSlug ?? "nota"}/${slug}`;
}

export function truncar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 1)}…`;
}
