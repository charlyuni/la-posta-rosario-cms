"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { createAdminClient } from "@/lib/supabase/admin";
import { crearPortada } from "@/lib/ingesta/imagen";
import type { ActionState } from "@/components/action-form";

/** Genera la placa de portada con la marca y se la asigna a la nota. */
export async function generarPortadaNota(id: string, _: ActionState): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const { data: a, error } = await db.from("articles").select("titulo, slug, categories ( nombre, color )").eq("id", id).single();
    if (error || !a) throw new Error(error?.message ?? "No existe la nota.");
    const { data: sitio } = await db.from("site_config").select("nombre_portal, color_tinta, color_papel, color_acento").eq("id", 1).maybeSingle();
    const cat = a.categories as unknown as { nombre: string; color: string | null } | null;
    const url = await crearPortada(a.slug, {
      titulo: a.titulo,
      seccion: cat?.nombre ?? "Rosario",
      colorSeccion: cat?.color,
      nombrePortal: sitio?.nombre_portal,
      colorFondo: sitio?.color_tinta,
      colorTexto: sitio?.color_papel,
      colorAcento: sitio?.color_acento,
    });
    // Evita que el navegador muestre la versión anterior si se regenera
    const conVersion = `${url}?v=${Date.now().toString(36)}`;
    const { error: e2 } = await db
      .from("articles")
      .update({ imagen_portada: conVersion, alt_imagen: `Placa con el titular: ${a.titulo}` })
      .eq("id", id);
    if (e2) throw new Error(e2.message);
    revalidatePath(`/admin/articulos/${id}`);
    return "Placa generada y asignada como imagen de portada.";
  });
}
