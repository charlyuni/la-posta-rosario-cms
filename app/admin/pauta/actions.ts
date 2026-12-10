"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { loadMetaConfig } from "@/lib/meta/config";
import { cambiarEstado, crearPromocion } from "@/lib/meta/ads";
import { errorMessage } from "@/lib/meta/graph";
import { actualizarMetricas } from "@/lib/pauta/actualizar";
import type { ActionState } from "@/components/action-form";
import type { AdCampaign } from "@/lib/types";

export async function promocionar(articleId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    const { userId } = await requireEditor();
    const db = createAdminClient();
    const meta = await loadMetaConfig(db);
    if (!meta.ad_account_id) throw new Error("Falta la cuenta publicitaria en la pantalla Meta.");

    const { data: post } = await db
      .from("social_posts_log")
      .select("post_id_externo")
      .eq("article_id", articleId)
      .eq("plataforma", "facebook")
      .eq("estado", "publicado")
      .order("creado_en", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!post?.post_id_externo) throw new Error("Primero publicá la nota en Facebook: la pauta promociona ese posteo.");

    const { data: nota } = await db.from("articles").select("titulo, categoria_id").eq("id", articleId).single();
    const num = (k: string) => Number(String(fd.get(k) ?? "").replace(",", "."));
    const presupuesto = num("presupuesto");
    const dias = Math.round(num("dias"));
    if (!(presupuesto > 0)) throw new Error("Presupuesto diario inválido.");
    if (!(dias >= 1 && dias <= 30)) throw new Error("Los días tienen que estar entre 1 y 30.");

    const inicio = new Date(Date.now() + 5 * 60 * 1000);
    const fin = new Date(inicio.getTime() + dias * 24 * 3600 * 1000);
    const audiencia = {
      latitud: num("latitud"),
      longitud: num("longitud"),
      radio_km: Math.round(num("radio_km")),
      edad_min: Math.round(num("edad_min")),
      edad_max: Math.round(num("edad_max")),
    };
    const esPolitica = fd.get("es_politica") === "on";

    const { data: fila, error } = await db
      .from("ad_campaigns")
      .insert({
        article_id: articleId,
        fb_post_id: post.post_id_externo,
        presupuesto_diario: presupuesto,
        dias,
        inicio: inicio.toISOString(),
        fin: fin.toISOString(),
        audiencia,
        es_politica: esPolitica,
        estado: "creando",
        creado_por: userId,
      })
      .select("id")
      .single();
    if (error || !fila) throw new Error(error?.message ?? "No se pudo registrar la campaña");

    try {
      const ids = await crearPromocion({
        adAccountId: meta.ad_account_id,
        fbPostId: post.post_id_externo,
        instagramUserId: fd.get("instagram") === "on" ? meta.instagram_user_id : null,
        nombre: nota?.titulo ?? articleId,
        presupuestoDiario: presupuesto,
        inicio,
        fin,
        latitud: audiencia.latitud,
        longitud: audiencia.longitud,
        radioKm: audiencia.radio_km,
        edadMin: audiencia.edad_min,
        edadMax: audiencia.edad_max,
        esPolitica,
      });
      const activar = fd.get("activar") === "on";
      if (activar) await cambiarEstado(ids, "ACTIVE");
      await db.from("ad_campaigns").update({ ...ids, estado: activar ? "activa" : "pausada", error: null }).eq("id", fila.id);
    } catch (err) {
      await db.from("ad_campaigns").update({ estado: "error", error: errorMessage(err).slice(0, 500) }).eq("id", fila.id);
      throw err;
    }

    revalidatePath(`/admin/articulos/${articleId}`);
    revalidatePath("/admin/pauta");
    redirect(`/admin/articulos/${articleId}?promocion=ok`);
  });
}

async function cargar(id: string): Promise<AdCampaign> {
  await requireEditor();
  const db = createAdminClient();
  const { data, error } = await db.from("ad_campaigns").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Campaña no encontrada");
  return data as AdCampaign;
}

export async function activarCampana(id: string): Promise<ActionState> {
  return seguro(async () => {
    const c = await cargar(id);
    await cambiarEstado({ campaign_id: c.campaign_id ?? undefined, adset_id: c.adset_id ?? undefined, ad_id: c.ad_id ?? undefined }, "ACTIVE");
    await createAdminClient().from("ad_campaigns").update({ estado: "activa", error: null }).eq("id", id);
    revalidatePath("/admin/pauta");
    revalidatePath(`/admin/articulos/${c.article_id}`);
    return "Campaña activada. Meta la revisa antes de empezar a mostrarla (minutos a horas).";
  });
}

export async function pausarCampana(id: string): Promise<ActionState> {
  return seguro(async () => {
    const c = await cargar(id);
    await cambiarEstado({ campaign_id: c.campaign_id ?? undefined }, "PAUSED");
    await createAdminClient().from("ad_campaigns").update({ estado: "pausada" }).eq("id", id);
    revalidatePath("/admin/pauta");
    revalidatePath(`/admin/articulos/${c.article_id}`);
    return "Campaña pausada.";
  });
}

export async function refrescarMetricas(): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const { data } = await db.from("ad_campaigns").select("*").in("estado", ["activa", "pausada", "finalizada"]).order("creado_en", { ascending: false }).limit(30);
    await actualizarMetricas(db, (data ?? []) as AdCampaign[]);
    revalidatePath("/admin/pauta");
    return `Métricas actualizadas (${data?.length ?? 0} campañas).`;
  });
}
