"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { loadMetaConfig } from "@/lib/meta/config";
import {
  createTemplate,
  fetchTemplates,
  normalizarTelefono,
  sendText,
  subirImagenEjemplo,
  type BroadcastParams,
  type TemplateComponentInput,
} from "@/lib/meta/whatsapp";
import { crearBroadcast, procesarCola } from "@/lib/whatsapp/broadcast";
import type { ActionState } from "@/components/action-form";

// ---------------------------------------------------------------------------
// Suscriptores
// ---------------------------------------------------------------------------

export async function agregarSuscriptor(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const tel = normalizarTelefono(String(fd.get("telefono") ?? ""));
    if (!tel) throw new Error("Teléfono inválido. Usá código de área sin 0 ni 15, ej. 341 1234567.");
    if (fd.get("consentimiento") !== "on") throw new Error("Tenés que confirmar que la persona dio su consentimiento.");
    const supabase = await createClient();
    const { error } = await supabase.from("whatsapp_subscribers").upsert(
      {
        telefono: tel,
        nombre: String(fd.get("nombre") ?? "").trim() || null,
        origen: "manual",
        estado: "activo",
        baja_en: null,
        consentimiento_texto: `Alta manual desde el panel: ${String(fd.get("detalle") ?? "consentimiento verbal o escrito").trim()}`,
        consentimiento_en: new Date().toISOString(),
      },
      { onConflict: "telefono" }
    );
    if (error) throw new Error(error.message);
    revalidatePath("/admin/whatsapp/suscriptores");
    return `Agregado: +${tel}`;
  });
}

/** Importa un CSV (archivo o texto pegado) con columnas telefono[,nombre]. */
export async function importarCsv(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    if (fd.get("consentimiento") !== "on") throw new Error("Confirmá que todas estas personas aceptaron recibir noticias por WhatsApp.");
    const origenTexto = String(fd.get("origen") ?? "").trim();
    if (!origenTexto) throw new Error("Indicá de dónde salió la lista (ej. formulario del evento X).");

    let texto = String(fd.get("texto") ?? "");
    const file = fd.get("archivo");
    if (file && typeof file === "object" && "text" in file && (file as File).size > 0) texto = await (file as File).text();
    const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lineas.length) throw new Error("No hay filas para importar.");

    const filas: Record<string, unknown>[] = [];
    const invalidos: string[] = [];
    const ahora = new Date().toISOString();
    for (const linea of lineas) {
      const [telRaw, ...resto] = linea.split(/[;,\t]/);
      if (/tel/i.test(telRaw)) continue; // encabezado
      const tel = normalizarTelefono(telRaw);
      if (!tel) {
        invalidos.push(telRaw);
        continue;
      }
      filas.push({
        telefono: tel,
        nombre: resto.join(" ").replace(/"/g, "").trim() || null,
        origen: "csv",
        estado: "activo",
        consentimiento_texto: `Importado por CSV: ${origenTexto}`,
        consentimiento_en: ahora,
      });
    }
    // Sin duplicados dentro del mismo archivo
    const unicos = Array.from(new Map(filas.map((f) => [f.telefono, f])).values());

    // No reactivar a quien se dio de baja: respetar su decisión
    const supabase = await createClient();
    const { data: bajas } = await supabase
      .from("whatsapp_subscribers")
      .select("telefono")
      .eq("estado", "baja")
      .in("telefono", unicos.map((u) => u.telefono as string));
    const enBaja = new Set((bajas ?? []).map((b) => b.telefono));
    const aImportar = unicos.filter((u) => !enBaja.has(u.telefono as string));

    for (let i = 0; i < aImportar.length; i += 500) {
      const { error } = await supabase
        .from("whatsapp_subscribers")
        .upsert(aImportar.slice(i, i + 500), { onConflict: "telefono", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    revalidatePath("/admin/whatsapp/suscriptores");
    return `Importados ${aImportar.length}. ${enBaja.size ? `${enBaja.size} omitidos porque se habían dado de baja. ` : ""}${
      invalidos.length ? `${invalidos.length} teléfonos inválidos: ${invalidos.slice(0, 5).join(", ")}${invalidos.length > 5 ? "…" : ""}` : ""
    }`;
  });
}

export async function cambiarEstadoSuscriptor(id: string, estado: "activo" | "baja") {
  await requireEditor();
  const supabase = await createClient();
  const { error } = await supabase
    .from("whatsapp_subscribers")
    .update({ estado, baja_en: estado === "baja" ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/whatsapp/suscriptores");
}

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

export async function sincronizarPlantillas(_: ActionState): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const meta = await loadMetaConfig(db);
    if (!meta.waba_id) throw new Error("Falta el ID de la cuenta de WhatsApp Business en la pantalla Meta.");
    const plantillas = await fetchTemplates(meta.waba_id);
    const ahora = new Date().toISOString();
    if (plantillas.length) {
      const { error } = await db.from("whatsapp_templates").upsert(
        plantillas.map((t) => ({
          wa_template_id: t.id,
          nombre: t.name,
          idioma: t.language,
          categoria: t.category,
          estado: t.status,
          componentes: t.components,
          sincronizado_en: ahora,
        })),
        { onConflict: "nombre,idioma" }
      );
      if (error) throw new Error(error.message);
    }
    // Las que ya no existen en Meta
    await db.from("whatsapp_templates").delete().lt("sincronizado_en", ahora);
    revalidatePath("/admin/whatsapp/plantillas");
    return `Sincronizadas ${plantillas.length} plantillas.`;
  });
}

export async function crearPlantilla(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const meta = await loadMetaConfig(db);
    if (!meta.waba_id) throw new Error("Falta el ID de la cuenta de WhatsApp Business en la pantalla Meta.");

    const nombre = String(fd.get("nombre") ?? "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    if (!nombre) throw new Error("Poné un nombre (minúsculas y guiones bajos).");
    const idioma = String(fd.get("idioma") ?? "es_AR");
    const categoria = String(fd.get("categoria") ?? "MARKETING") as "MARKETING" | "UTILITY";
    const cuerpo = String(fd.get("cuerpo") ?? "").trim();
    const pie = String(fd.get("pie") ?? "").trim();
    const boton = String(fd.get("boton_texto") ?? "").trim();
    const urlBase = String(fd.get("boton_url") ?? "").trim();
    const imagenEjemplo = String(fd.get("imagen_ejemplo") ?? "").trim();

    const vars = Array.from(new Set(Array.from(cuerpo.matchAll(/\{\{(\d+)\}\}/g)).map((m) => Number(m[1])))).sort((a, b) => a - b);
    vars.forEach((v, i) => {
      if (v !== i + 1) throw new Error("Las variables del cuerpo tienen que ser {{1}}, {{2}}, {{3}}… en orden y sin saltos.");
    });
    if (/^\s*\{\{\d+\}\}|\{\{\d+\}\}\s*$/.test(cuerpo)) {
      throw new Error("Meta no acepta que el cuerpo empiece o termine con una variable. Agregá texto antes o después.");
    }
    const ejemplos = String(fd.get("ejemplos") ?? "")
      .split("|")
      .map((e) => e.trim());
    if (vars.length && ejemplos.filter(Boolean).length < vars.length) {
      throw new Error(`Meta pide un ejemplo por variable: cargá ${vars.length} separados por "|".`);
    }

    const components: TemplateComponentInput[] = [];
    if (imagenEjemplo) {
      const handle = await subirImagenEjemplo(imagenEjemplo);
      components.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [handle] } });
    }
    components.push({
      type: "BODY",
      text: cuerpo,
      ...(vars.length ? { example: { body_text: [ejemplos.slice(0, vars.length)] } } : {}),
    });
    if (pie) components.push({ type: "FOOTER", text: pie });
    if (boton && urlBase) {
      const dinamico = urlBase.includes("{{1}}");
      components.push({
        type: "BUTTONS",
        buttons: [{ type: "URL", text: boton, url: urlBase, ...(dinamico ? { example: [urlBase.replace("{{1}}", "ciudad/nota-de-ejemplo")] } : {}) }],
      });
    }

    const res = await createTemplate(meta.waba_id, { name: nombre, language: idioma, category: categoria, components });
    await db.from("whatsapp_templates").upsert(
      { wa_template_id: res.id, nombre, idioma, categoria: res.category ?? categoria, estado: res.status, componentes: components },
      { onConflict: "nombre,idioma" }
    );
    revalidatePath("/admin/whatsapp/plantillas");
    return `Plantilla enviada a revisión (estado: ${res.status}). Meta suele responder en minutos u horas; después tocá “Sincronizar”.`;
  });
}

// ---------------------------------------------------------------------------
// Envíos
// ---------------------------------------------------------------------------

export async function crearEnvio(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    const { userId } = await requireEditor();
    const db = createAdminClient();
    const [plantillaNombre, plantillaIdioma] = String(fd.get("plantilla") ?? "").split("|");
    if (!plantillaNombre) throw new Error("Elegí una plantilla aprobada.");

    const parametros: BroadcastParams = { body: {}, header: {}, button: {} };
    for (const [k, v] of Array.from(fd.entries())) {
      const valor = String(v);
      if (k === "header_media") parametros.header_media = valor.trim() || undefined;
      else if (k.startsWith("body:")) parametros.body![k.slice(5)] = valor;
      else if (k.startsWith("header:")) parametros.header![k.slice(7)] = valor;
      else if (k.startsWith("button:")) parametros.button![k.slice(7)] = valor;
    }

    const prueba = String(fd.get("prueba") ?? "")
      .split(/[,;\n]/)
      .map((t) => normalizarTelefono(t))
      .filter((t): t is string => !!t);
    const esPrueba = fd.get("modo") === "prueba";
    if (esPrueba && !prueba.length) throw new Error("Cargá al menos un teléfono válido para la prueba.");

    const { id, total } = await crearBroadcast(db, {
      articleId: String(fd.get("article_id") ?? "") || null,
      titulo: String(fd.get("titulo") ?? plantillaNombre),
      plantillaNombre,
      plantillaIdioma,
      parametros,
      categorias: fd.getAll("categorias").map(String),
      userId,
      soloTelefonos: esPrueba ? prueba : undefined,
    });

    // Los primeros salen ya; el resto lo envía el cron cada minuto
    await procesarCola(300).catch(() => undefined);
    revalidatePath("/admin/whatsapp");
    redirect(`/admin/whatsapp?envio=${id}&total=${total}`);
  });
}

export async function cancelarEnvio(id: string) {
  await requireEditor();
  const supabase = await createClient();
  const { error } = await supabase.from("whatsapp_broadcasts").update({ estado: "cancelado" }).eq("id", id).in("estado", ["en_cola", "enviando"]);
  if (error) throw new Error(error.message);
  await supabase.from("whatsapp_messages").update({ estado: "fallido", error: "Envío cancelado" }).eq("broadcast_id", id).eq("estado", "pendiente");
  revalidatePath("/admin/whatsapp");
}

/** Respuesta libre a un suscriptor (solo dentro de las 24 h desde su último mensaje). */
export async function responder(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const db = createAdminClient();
    const meta = await loadMetaConfig(db);
    if (!meta.whatsapp_phone_number_id) throw new Error("Falta el ID del número de WhatsApp.");
    const telefono = String(fd.get("telefono") ?? "");
    const texto = String(fd.get("texto") ?? "").trim();
    if (!texto) throw new Error("Escribí un mensaje.");
    const waId = await sendText(meta.whatsapp_phone_number_id, telefono, texto);
    await db.from("whatsapp_messages").insert({ telefono, direccion: "saliente", wa_message_id: waId, tipo: "text", contenido: texto, estado: "enviado" });
    revalidatePath("/admin/whatsapp");
    return "Respuesta enviada.";
  });
}
