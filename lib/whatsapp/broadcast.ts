import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadMetaConfig } from "@/lib/meta/config";
import { errorMessage } from "@/lib/meta/graph";
import { analizarPlantilla, construirComponentes, sendTemplate, type BroadcastParams } from "@/lib/meta/whatsapp";
import type { WhatsAppMessage, WhatsAppSubscriber, WhatsAppTemplate } from "@/lib/types";

export interface NuevoBroadcast {
  articleId: string | null;
  titulo: string;
  plantillaNombre: string;
  plantillaIdioma: string;
  parametros: BroadcastParams;
  categorias: string[];
  userId: string | null;
  /** Si se indica, envía solo a estos teléfonos (prueba). */
  soloTelefonos?: string[];
}

/** Crea el envío y encola un mensaje por suscriptor activo del segmento. */
export async function crearBroadcast(db: SupabaseClient, input: NuevoBroadcast): Promise<{ id: string; total: number }> {
  let elegidos: { id: string | null; telefono: string }[];
  const segmento = input.categorias.filter(Boolean);

  if (input.soloTelefonos?.length) {
    // Envío de prueba: va a estos números aunque no estén suscriptos
    const { data } = await db.from("whatsapp_subscribers").select("id, telefono").in("telefono", input.soloTelefonos);
    const porTel = new Map((data ?? []).map((d) => [d.telefono, d.id as string]));
    elegidos = input.soloTelefonos.map((t) => ({ id: porTel.get(t) ?? null, telefono: t }));
  } else {
    const destinatarios: Pick<WhatsAppSubscriber, "id" | "telefono" | "categorias">[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("whatsapp_subscribers")
        .select("id, telefono, categorias")
        .eq("estado", "activo")
        .order("creado_en")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      destinatarios.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    elegidos = segmento.length
      ? destinatarios.filter((d) => !d.categorias?.length || d.categorias.some((c) => segmento.includes(c)))
      : destinatarios;
  }

  if (elegidos.length === 0) throw new Error("No hay suscriptores activos en ese segmento.");

  const { data: broadcast, error } = await db
    .from("whatsapp_broadcasts")
    .insert({
      article_id: input.articleId,
      titulo: input.soloTelefonos?.length ? `[Prueba] ${input.titulo}` : input.titulo,
      plantilla_nombre: input.plantillaNombre,
      plantilla_idioma: input.plantillaIdioma,
      parametros: input.parametros,
      categorias: segmento,
      total: elegidos.length,
      creado_por: input.userId,
      estado: "en_cola",
    })
    .select("id")
    .single();
  if (error || !broadcast) throw new Error(error?.message ?? "No se pudo crear el envío");

  for (let i = 0; i < elegidos.length; i += 1000) {
    const lote = elegidos.slice(i, i + 1000).map((d) => ({
      broadcast_id: broadcast.id,
      subscriber_id: d.id,
      telefono: d.telefono,
      direccion: "saliente",
      tipo: "template",
      contenido: input.plantillaNombre,
      estado: "pendiente",
    }));
    const { error: insErr } = await db.from("whatsapp_messages").insert(lote);
    if (insErr) throw new Error(insErr.message);
  }

  return { id: broadcast.id, total: elegidos.length };
}

async function enParalelo<T>(items: T[], concurrencia: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrencia, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/**
 * Envía un lote de la cola. Lo llama el cron cada minuto y también el panel
 * apenas se crea un envío, para que los primeros salgan al instante.
 */
export async function procesarCola(limite = 300): Promise<{ enviados: number; fallidos: number }> {
  const db = createAdminClient();
  const meta = await loadMetaConfig(db);
  if (!meta.whatsapp_phone_number_id) throw new Error("Falta el ID del número de WhatsApp en la pantalla Meta.");

  const { data: lote, error } = await db.rpc("reclamar_mensajes_whatsapp", { p_limite: limite });
  if (error) throw new Error(error.message);
  const mensajes = (lote ?? []) as WhatsAppMessage[];

  const broadcastIds = Array.from(new Set(mensajes.map((m) => m.broadcast_id).filter(Boolean))) as string[];
  let enviados = 0;
  let fallidos = 0;

  if (mensajes.length) {
    const [{ data: broadcasts }, { data: subs }] = await Promise.all([
      db.from("whatsapp_broadcasts").select("*").in("id", broadcastIds),
      db.from("whatsapp_subscribers").select("id, nombre, estado").in(
        "id",
        mensajes.map((m) => m.subscriber_id).filter(Boolean) as string[]
      ),
    ]);
    const subsById = new Map((subs ?? []).map((s) => [s.id, s]));

    const plantillas = new Map<string, WhatsAppTemplate>();
    for (const b of broadcasts ?? []) {
      const { data: tpl } = await db
        .from("whatsapp_templates")
        .select("*")
        .eq("nombre", b.plantilla_nombre)
        .eq("idioma", b.plantilla_idioma)
        .maybeSingle();
      if (tpl) plantillas.set(b.id, tpl as WhatsAppTemplate);
      if (b.estado === "en_cola") {
        await db.from("whatsapp_broadcasts").update({ estado: "enviando", iniciado_en: new Date().toISOString() }).eq("id", b.id);
      }
    }
    const broadcastsById = new Map((broadcasts ?? []).map((b) => [b.id, b]));

    await enParalelo(mensajes, 20, async (m) => {
      const b = broadcastsById.get(m.broadcast_id!);
      const tpl = plantillas.get(m.broadcast_id!);
      const sub = m.subscriber_id ? subsById.get(m.subscriber_id) : undefined;
      try {
        if (!b || !tpl) throw new Error("Plantilla no sincronizada; tocá 'Sincronizar plantillas'.");
        if (sub && sub.estado !== "activo") throw new Error("El suscriptor se dio de baja.");
        const components = construirComponentes(analizarPlantilla(tpl), b.parametros as BroadcastParams, sub?.nombre);
        const waId = await sendTemplate(
          meta.whatsapp_phone_number_id!,
          m.telefono,
          { name: b.plantilla_nombre, language: b.plantilla_idioma },
          components
        );
        await db.from("whatsapp_messages").update({ estado: "enviado", wa_message_id: waId, error: null }).eq("id", m.id);
        enviados++;
      } catch (err) {
        await db.from("whatsapp_messages").update({ estado: "fallido", error: errorMessage(err).slice(0, 500) }).eq("id", m.id);
        fallidos++;
      }
    });
  }

  // Cerrar los envíos que ya no tienen pendientes
  const { data: activos } = await db.from("whatsapp_broadcasts").select("id").eq("estado", "enviando");
  for (const b of activos ?? []) {
    const { count } = await db
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("broadcast_id", b.id)
      .in("estado", ["pendiente", "procesando"]);
    if (!count) {
      await db.from("whatsapp_broadcasts").update({ estado: "completado", completado_en: new Date().toISOString() }).eq("id", b.id);
    }
  }

  return { enviados, fallidos };
}
