import { createClient } from "@/lib/supabase/server";
import { articleUrl, loadMetaConfig } from "@/lib/meta/config";
import { analizarPlantilla } from "@/lib/meta/whatsapp";
import { PageHeader } from "@/components/ui";
import type { WhatsAppTemplate } from "@/lib/types";
import WhatsAppNav from "../nav";
import EnvioForm, { type NotaDatos } from "./envio-form";

export const dynamic = "force-dynamic";

export default async function EnviarPage({ searchParams }: { searchParams: { nota?: string } }) {
  const supabase = await createClient();
  const [{ data: tpls }, { data: categorias }, { count: activos }, { data: site }, meta] = await Promise.all([
    supabase.from("whatsapp_templates").select("*").eq("estado", "APPROVED").order("nombre"),
    supabase.from("categories").select("id, nombre").order("orden"),
    supabase.from("whatsapp_subscribers").select("id", { count: "exact", head: true }).eq("estado", "activo"),
    supabase.from("site_config").select("dominio").eq("id", 1).single(),
    loadMetaConfig(supabase).catch(() => null),
  ]);

  let nota: NotaDatos | null = null;
  if (searchParams.nota) {
    const { data: a } = await supabase
      .from("articles")
      .select("id, titulo, bajada, slug, imagen_portada, categories ( slug )")
      .eq("id", searchParams.nota)
      .maybeSingle();
    if (a) {
      const cat = (a.categories as unknown as { slug: string } | null)?.slug ?? "nota";
      nota = {
        id: a.id,
        titulo: a.titulo,
        bajada: a.bajada ?? "",
        url: articleUrl({ dominio: site?.dominio ?? null }, cat, a.slug),
        ruta: `${cat}/${a.slug}`,
        imagen: a.imagen_portada ?? "",
      };
    }
  }

  // Suscriptores por categoría (para mostrar el tamaño del segmento)
  const { data: subs } = await supabase.from("whatsapp_subscribers").select("categorias").eq("estado", "activo").limit(10000);
  const cats = (categorias ?? []).map((c) => ({
    ...c,
    suscriptores: (subs ?? []).filter((s) => !s.categorias?.length || s.categorias.includes(c.id)).length,
  }));

  const plantillas = ((tpls ?? []) as WhatsAppTemplate[]).map((t) => ({
    value: `${t.nombre}|${t.idioma}`,
    label: `${t.nombre} (${t.idioma}) · ${t.categoria.toLowerCase()}`,
    shape: analizarPlantilla(t),
  }));
  const porDefecto = meta?.whatsapp_plantilla_default
    ? plantillas.find((p) => p.value.startsWith(`${meta.whatsapp_plantilla_default}|`))?.value ?? ""
    : "";

  return (
    <div>
      <PageHeader kicker="WhatsApp" title={nota ? "Enviar esta nota por WhatsApp" : "Nuevo envío"}>
        Probá primero con tu propio número. Los envíos salen en tandas de hasta 900 por minuto.
      </PageHeader>
      <WhatsAppNav actual="/admin/whatsapp/enviar" />
      <EnvioForm plantillas={plantillas} porDefecto={porDefecto} nota={nota} categorias={cats} activos={activos ?? 0} />
    </div>
  );
}
