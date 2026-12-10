"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import type { ActionState } from "@/components/action-form";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim() || null;
const n = (fd: FormData, k: string, def: number) => {
  const v = Number(String(fd.get(k) ?? "").replace(",", "."));
  return Number.isFinite(v) && String(fd.get(k) ?? "") !== "" ? v : def;
};

export async function guardarMeta(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const supabase = await createClient();

    const ad = s(fd, "ad_account_id");
    const { error } = await supabase
      .from("meta_config")
      .update({
        page_id: s(fd, "page_id"),
        instagram_user_id: s(fd, "instagram_user_id"),
        waba_id: s(fd, "waba_id"),
        whatsapp_phone_number_id: s(fd, "whatsapp_phone_number_id"),
        ad_account_id: ad ? ad.replace(/^act_/, "") : null,
        publicar_facebook: fd.get("publicar_facebook") === "on",
        publicar_instagram: fd.get("publicar_instagram") === "on",
        hashtags: s(fd, "hashtags") ?? "",
        pauta_presupuesto_diario: n(fd, "pauta_presupuesto_diario", 2000),
        pauta_dias: n(fd, "pauta_dias", 3),
        pauta_latitud: n(fd, "pauta_latitud", -32.944243),
        pauta_longitud: n(fd, "pauta_longitud", -60.650539),
        pauta_radio_km: n(fd, "pauta_radio_km", 30),
        pauta_edad_min: n(fd, "pauta_edad_min", 18),
        pauta_edad_max: n(fd, "pauta_edad_max", 65),
        categorias_politicas: fd.getAll("categorias_politicas").map(String),
        whatsapp_plantilla_default: s(fd, "whatsapp_plantilla_default"),
        whatsapp_idioma_default: s(fd, "whatsapp_idioma_default") ?? "es_AR",
      })
      .eq("id", 1);
    if (error) throw new Error(error.message);

    // El código de verificación a veces se pega con el meta tag entero: extraer solo el content
    const verif = s(fd, "meta_verificacion_dominio");
    const codigo = verif?.match(/content=["']([^"']+)["']/)?.[1] ?? verif;
    const { error: e2 } = await supabase
      .from("site_config")
      .update({
        meta_verificacion_dominio: codigo,
        meta_pixel_id: s(fd, "meta_pixel_id"),
        whatsapp_alta_activa: fd.get("whatsapp_alta_activa") === "on",
      })
      .eq("id", 1);
    if (e2) throw new Error(e2.message);

    revalidatePath("/admin/meta");
    return "Guardado. El portal toma los cambios en hasta 1 minuto.";
  });
}
