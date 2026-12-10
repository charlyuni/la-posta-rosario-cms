"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { createAdminClient } from "@/lib/supabase/admin";
import { crearPortada } from "@/lib/ingesta/imagen";
import { buscarFoto, hayClavePexels } from "@/lib/ingesta/foto";
import { generarIlustracion, hayClaveIlustraciones, CREDITO_ILUSTRACION } from "@/lib/ingesta/ilustracion";
import type { ActionState } from "@/components/action-form";

/** Genera la placa de portada con la marca y se la asigna a la nota. */
export async function generarPortadaNota(id: string, _: ActionState): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const { data: a, error } = await db.from("articles").select("titulo, slug, imagen_portada, categories ( nombre, color )").eq("id", id).single();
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
    // La placa es la imagen para redes; si la nota no tiene foto, también la usa de portada
    const cambios: Record<string, string> = { imagen_redes: conVersion };
    if (!a.imagen_portada) {
      cambios.imagen_portada = conVersion;
      cambios.alt_imagen = `Placa con el titular: ${a.titulo}`;
    }
    const { error: e2 } = await db.from("articles").update(cambios).eq("id", id);
    if (e2) throw new Error(e2.message);
    revalidatePath(`/admin/articulos/${id}`);
    return a.imagen_portada ? "Placa generada para redes (Instagram, Facebook, X)." : "Placa generada: se usa en redes y como portada hasta que pongas una foto.";
  });
}

/** Busca una foto ilustrativa en Pexels y la pone como portada de la nota. */
export async function buscarFotoNota(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    if (!hayClavePexels()) throw new Error("Falta PEXELS_API_KEY en Vercel.");
    const consulta = String(fd.get("consulta") ?? "").trim();
    if (!consulta) throw new Error("Escribí qué foto buscar (mejor en inglés: 'city bus', 'stadium').");
    const db = createAdminClient();
    const { data: a } = await db.from("articles").select("imagen_portada").eq("id", id).single();
    const foto = await buscarFoto(consulta, { excluir: new Set([String(a?.imagen_portada ?? "")]) });
    if (!foto) throw new Error("No encontré fotos para esa búsqueda. Probá con otras palabras.");
    const { error } = await db
      .from("articles")
      .update({ imagen_portada: foto.url, alt_imagen: foto.alt || consulta, credito_imagen: `${foto.credito} (imagen ilustrativa)` })
      .eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath(`/admin/articulos/${id}`);
    return `Foto puesta: ${foto.credito}. Si no te gusta, buscá de nuevo y trae otra.`;
  });
}

/** Genera una ilustración original con IA a partir de una escena y la pone como portada. */
export async function generarIlustracionNota(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    if (!hayClaveIlustraciones()) throw new Error("Falta OPENAI_API_KEY en Vercel.");
    const escena = String(fd.get("escena") ?? "").trim();
    if (!escena) throw new Error("Describí la escena (ej.: 'colectivos en una parada de noche, sin gente').");
    const db = createAdminClient();
    const { data: a, error } = await db.from("articles").select("slug, categories ( slug )").eq("id", id).single();
    if (error || !a) throw new Error(error?.message ?? "No existe la nota.");
    const { data: sitio } = await db.from("site_config").select("color_acento").eq("id", 1).maybeSingle();
    const cat = a.categories as unknown as { slug: string } | null;
    const url = await generarIlustracion(`${a.slug}-${Date.now().toString(36)}`, escena, {
      sinPersonas: cat?.slug === "policiales",
      colorAcento: sitio?.color_acento,
    });
    if (!url) throw new Error("No se pudo generar la ilustración.");
    const { error: e2 } = await db
      .from("articles")
      .update({ imagen_portada: url, alt_imagen: `Ilustración: ${escena}`.slice(0, 250), credito_imagen: CREDITO_ILUSTRACION })
      .eq("id", id);
    if (e2) throw new Error(e2.message);
    revalidatePath(`/admin/articulos/${id}`);
    return "Ilustración generada y puesta como portada.";
  });
}
