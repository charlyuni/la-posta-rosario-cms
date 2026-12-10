import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadMetaConfig } from "@/lib/meta/config";
import { esPedidoDeAlta, esPedidoDeBaja, firmaValida, sendText } from "@/lib/meta/whatsapp";

export const dynamic = "force-dynamic";

// Verificación del webhook (Meta llama una vez con hub.challenge al configurarlo)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? "", { status: 200 });
  }
  return new Response("forbidden", { status: 403 });
}

const ORDEN_ESTADO: Record<string, number> = { pendiente: 0, procesando: 0, enviado: 1, entregado: 2, leido: 3, fallido: 4 };
const MAPA_ESTADO: Record<string, string> = { sent: "enviado", delivered: "entregado", read: "leido", failed: "fallido" };

interface WaStatus {
  id: string;
  status: string;
  recipient_id: string;
  errors?: { code: number; title: string; message?: string; error_data?: { details?: string } }[];
}
interface WaMessage {
  from: string;
  id: string;
  type: string;
  text?: { body: string };
  button?: { text: string; payload?: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
}
interface WaValue {
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  statuses?: WaStatus[];
  messages?: WaMessage[];
}

export async function POST(req: Request) {
  const raw = await req.text();
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret || !firmaValida(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("firma inválida", { status: 401 });
  }

  const body = JSON.parse(raw) as { entry?: { changes?: { field: string; value: WaValue }[] }[] };
  const db = createAdminClient();

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages") continue;
      const value = change.value;

      // 1) Estados de mensajes enviados
      for (const s of value.statuses ?? []) {
        const nuevo = MAPA_ESTADO[s.status];
        if (!nuevo) continue;
        const { data: actual } = await db.from("whatsapp_messages").select("id, estado").eq("wa_message_id", s.id).maybeSingle();
        if (!actual) continue;
        // Los webhooks pueden llegar desordenados: nunca retroceder (leído → entregado)
        if (nuevo !== "fallido" && (ORDEN_ESTADO[actual.estado] ?? 0) >= ORDEN_ESTADO[nuevo]) continue;
        const err = s.errors?.[0];
        await db
          .from("whatsapp_messages")
          .update({
            estado: nuevo,
            error: err ? `${err.code} ${err.title}${err.error_data?.details ? `: ${err.error_data.details}` : ""}` : null,
          })
          .eq("id", actual.id);
      }

      // 2) Mensajes entrantes
      for (const m of value.messages ?? []) {
        const texto = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`;
        const nombre = value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
        const ahora = new Date().toISOString();

        const { data: sub } = await db.from("whatsapp_subscribers").select("id, estado").eq("telefono", m.from).maybeSingle();

        await db.from("whatsapp_messages").upsert(
          {
            subscriber_id: sub?.id ?? null,
            telefono: m.from,
            direccion: "entrante",
            wa_message_id: m.id,
            tipo: m.type,
            contenido: texto,
            estado: "recibido",
          },
          { onConflict: "wa_message_id", ignoreDuplicates: true }
        );
        if (sub) await db.from("whatsapp_subscribers").update({ ultimo_mensaje_entrante_en: ahora }).eq("id", sub.id);

        let respuesta: string | null = null;
        if (esPedidoDeBaja(texto)) {
          if (sub && sub.estado === "activo") {
            await db.from("whatsapp_subscribers").update({ estado: "baja", baja_en: ahora }).eq("id", sub.id);
          }
          respuesta = "Listo, te dimos de baja y no vas a recibir más noticias por acá. Si querés volver, escribí ALTA.";
        } else if (esPedidoDeAlta(texto)) {
          await db.from("whatsapp_subscribers").upsert(
            {
              telefono: m.from,
              nombre,
              estado: "activo",
              baja_en: null,
              origen: sub ? undefined : "whatsapp",
              consentimiento_texto: `Escribió "${texto}" por WhatsApp`,
              consentimiento_en: ahora,
              ultimo_mensaje_entrante_en: ahora,
            },
            { onConflict: "telefono" }
          );
          respuesta = "¡Bienvenido/a! Vas a recibir las noticias más importantes de Rosario por acá. Para dejar de recibirlas, escribí BAJA.";
        }

        if (respuesta) {
          try {
            const meta = await loadMetaConfig(db);
            if (meta.whatsapp_phone_number_id) {
              const waId = await sendText(meta.whatsapp_phone_number_id, m.from, respuesta);
              await db.from("whatsapp_messages").insert({
                telefono: m.from,
                direccion: "saliente",
                wa_message_id: waId,
                tipo: "text",
                contenido: respuesta,
                estado: "enviado",
              });
            }
          } catch {
            // la baja/alta ya quedó registrada aunque falle la confirmación
          }
        }
      }
    }
  }

  // Meta reintenta si no recibe 200 rápido
  return NextResponse.json({ ok: true });
}
