import crypto from "node:crypto";
import { graph } from "./graph";
import type { WhatsAppTemplate } from "@/lib/types";

// ---------------------------------------------------------------------------
// Teléfonos
// ---------------------------------------------------------------------------

/**
 * Normaliza un teléfono argentino a E.164 sin "+", formato que usa WhatsApp:
 * 549 + código de área sin 0 + número sin 15. Ej: "0341 15-123-4567" → "5493411234567".
 * Números de otros países se aceptan si ya vienen con código de país.
 */
export function normalizarTelefono(input: string): string | null {
  let d = (input ?? "").replace(/[^0-9]/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);

  if (d.startsWith("54")) {
    d = d.slice(2);
    if (d.startsWith("9")) d = d.slice(1);
  } else if (d.length >= 11 && !d.startsWith("0")) {
    // Ya trae otro código de país
    return d.length <= 15 ? d : null;
  }
  if (d.startsWith("0")) d = d.slice(1);

  // Quitar el "15" que va después del código de área (2 a 4 dígitos)
  if (d.length === 12) {
    for (const len of [2, 3, 4]) {
      if (d.slice(len, len + 2) === "15") {
        d = d.slice(0, len) + d.slice(len + 2);
        break;
      }
    }
  }
  if (d.length !== 10) return null;
  return `549${d}`;
}

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

interface ApiTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  components: unknown[];
}

export async function fetchTemplates(wabaId: string): Promise<ApiTemplate[]> {
  const all: ApiTemplate[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const res = await graph<{ data: ApiTemplate[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      `${wabaId}/message_templates`,
      { params: { fields: "id,name,language,category,status,components", limit: 100, after }, context: "WhatsApp (plantillas)" }
    );
    all.push(...res.data);
    if (!res.paging?.next) break;
    after = res.paging.cursors?.after;
  }
  return all;
}

export interface TemplateComponentInput {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS";
  format?: "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
  text?: string;
  example?: Record<string, unknown>;
  buttons?: { type: "URL" | "QUICK_REPLY" | "PHONE_NUMBER"; text: string; url?: string; example?: string[] }[];
}

export async function createTemplate(
  wabaId: string,
  input: { name: string; language: string; category: "MARKETING" | "UTILITY"; components: TemplateComponentInput[] }
) {
  return graph<{ id: string; status: string; category: string }>(`${wabaId}/message_templates`, {
    method: "POST",
    json: input,
    context: "WhatsApp (crear plantilla)",
  });
}

export interface TemplateVariable {
  /** Dónde va: header (texto), body o el sufijo dinámico del botón URL. */
  slot: "header" | "body" | "button";
  /** "1", "2"… (posicional) o el nombre del parámetro (plantillas con parámetros nombrados). */
  key: string;
  buttonIndex?: number;
}

export interface TemplateShape {
  headerFormat: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
  variables: TemplateVariable[];
  bodyText: string;
}

const VAR_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Lee los componentes de una plantilla y devuelve qué variables hay que completar. */
export function analizarPlantilla(tpl: Pick<WhatsAppTemplate, "componentes">): TemplateShape {
  const comps = (tpl.componentes ?? []) as TemplateComponentInput[];
  const shape: TemplateShape = { headerFormat: "NONE", variables: [], bodyText: "" };
  for (const c of comps) {
    if (c.type === "HEADER") {
      shape.headerFormat = (c.format ?? "TEXT") as TemplateShape["headerFormat"];
      if (c.format === "TEXT" && c.text) {
        for (const m of c.text.matchAll(VAR_RE)) shape.variables.push({ slot: "header", key: m[1] });
      }
    }
    if (c.type === "BODY" && c.text) {
      shape.bodyText = c.text;
      const seen = new Set<string>();
      for (const m of c.text.matchAll(VAR_RE)) {
        if (seen.has(m[1])) continue;
        seen.add(m[1]);
        shape.variables.push({ slot: "body", key: m[1] });
      }
    }
    if (c.type === "BUTTONS") {
      (c.buttons ?? []).forEach((b, i) => {
        if (b.type === "URL" && b.url && VAR_RE.test(b.url)) {
          shape.variables.push({ slot: "button", key: "1", buttonIndex: i });
        }
        VAR_RE.lastIndex = 0;
      });
    }
  }
  return shape;
}

export interface BroadcastParams {
  header_media?: string;                 // URL de la imagen/video del encabezado
  header?: Record<string, string>;       // variables del encabezado de texto
  body?: Record<string, string>;         // variables del cuerpo, por clave
  button?: Record<string, string>;       // sufijo del botón URL, por índice
}

function aplicarNombre(valor: string, nombre: string | null | undefined): string {
  return valor.replace(/\{nombre\}/g, nombre?.trim() || "");
}

/** Arma el objeto "components" para la API de mensajes. */
export function construirComponentes(shape: TemplateShape, params: BroadcastParams, nombre?: string | null) {
  const components: Record<string, unknown>[] = [];
  const isNamed = (k: string) => !/^\d+$/.test(k);
  const textParam = (key: string, value: string) => ({
    type: "text",
    text: aplicarNombre(value, nombre) || "-",
    ...(isNamed(key) ? { parameter_name: key } : {}),
  });
  const ordenar = (vars: TemplateVariable[]) =>
    [...vars].sort((a, b) => (isNamed(a.key) || isNamed(b.key) ? 0 : Number(a.key) - Number(b.key)));

  if (shape.headerFormat === "IMAGE" || shape.headerFormat === "VIDEO" || shape.headerFormat === "DOCUMENT") {
    const kind = shape.headerFormat.toLowerCase();
    if (params.header_media) components.push({ type: "header", parameters: [{ type: kind, [kind]: { link: params.header_media } }] });
  } else {
    const hv = shape.variables.filter((v) => v.slot === "header");
    if (hv.length) components.push({ type: "header", parameters: ordenar(hv).map((v) => textParam(v.key, params.header?.[v.key] ?? "")) });
  }

  const bv = shape.variables.filter((v) => v.slot === "body");
  if (bv.length) components.push({ type: "body", parameters: ordenar(bv).map((v) => textParam(v.key, params.body?.[v.key] ?? "")) });

  for (const v of shape.variables.filter((x) => x.slot === "button")) {
    components.push({
      type: "button",
      sub_type: "url",
      index: String(v.buttonIndex ?? 0),
      parameters: [{ type: "text", text: params.button?.[String(v.buttonIndex ?? 0)] ?? "" }],
    });
  }
  return components;
}

// ---------------------------------------------------------------------------
// Envío
// ---------------------------------------------------------------------------

export async function sendTemplate(
  phoneNumberId: string,
  to: string,
  template: { name: string; language: string },
  components: unknown[]
): Promise<string> {
  const res = await graph<{ messages: { id: string }[] }>(`${phoneNumberId}/messages`, {
    method: "POST",
    json: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: { name: template.name, language: { code: template.language }, components },
    },
    context: "WhatsApp (enviar plantilla)",
  });
  return res.messages[0].id;
}

/** Texto libre: solo funciona dentro de las 24 h desde el último mensaje del suscriptor. */
export async function sendText(phoneNumberId: string, to: string, body: string): Promise<string> {
  const res = await graph<{ messages: { id: string }[] }>(`${phoneNumberId}/messages`, {
    method: "POST",
    json: { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body, preview_url: true } },
    context: "WhatsApp (enviar texto)",
  });
  return res.messages[0].id;
}

export async function markAsRead(phoneNumberId: string, messageId: string) {
  await graph(`${phoneNumberId}/messages`, {
    method: "POST",
    json: { messaging_product: "whatsapp", status: "read", message_id: messageId },
    context: "WhatsApp (marcar leído)",
  });
}

export async function getPhoneInfo(phoneNumberId: string) {
  return graph<{ id: string; display_phone_number: string; verified_name: string; quality_rating?: string; messaging_limit_tier?: string }>(
    phoneNumberId,
    { params: { fields: "id,display_phone_number,verified_name,quality_rating,messaging_limit_tier" }, context: "WhatsApp (número)" }
  );
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

/** Verifica la firma X-Hub-Signature-256 que Meta agrega a cada webhook. */
export function firmaValida(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const received = signatureHeader.slice("sha256=".length);
  if (received.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(received, "hex"), Buffer.from(expected, "hex"));
}

const PALABRAS_BAJA = ["baja", "stop", "parar", "cancelar", "desuscribir", "desuscribirme", "no quiero mas", "no quiero más"];
const PALABRAS_ALTA = ["alta", "suscribir", "suscribirme", "quiero recibir", "start"];

function limpiar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[.!¡¿?]+/g, "");
}

export function esPedidoDeBaja(texto: string): boolean {
  const t = limpiar(texto);
  return PALABRAS_BAJA.some((p) => t === limpiar(p));
}

export function esPedidoDeAlta(texto: string): boolean {
  const t = limpiar(texto);
  return PALABRAS_ALTA.some((p) => t === limpiar(p));
}

/**
 * Sube una imagen de ejemplo con la API de carga reanudable y devuelve el
 * "handle" que Meta pide al crear una plantilla con encabezado de imagen.
 */
export async function subirImagenEjemplo(imageUrl: string): Promise<string> {
  const appId = process.env.META_APP_ID;
  if (!appId) throw new Error("Para plantillas con imagen hace falta META_APP_ID en las variables de entorno.");
  const img = await fetch(imageUrl);
  if (!img.ok) throw new Error(`No se pudo descargar la imagen de ejemplo (${img.status}).`);
  const bytes = Buffer.from(await img.arrayBuffer());
  const type = img.headers.get("content-type")?.split(";")[0] || "image/jpeg";

  const session = await graph<{ id: string }>(`${appId}/uploads`, {
    method: "POST",
    params: { file_length: bytes.length, file_type: type, file_name: "ejemplo.jpg" },
    context: "WhatsApp (iniciar carga)",
  });

  const { GRAPH_VERSION, metaToken } = await import("./graph");
  const res = await fetch(`${process.env.META_GRAPH_BASE_URL || "https://graph.facebook.com"}/${GRAPH_VERSION}/${session.id}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${metaToken()}`, file_offset: "0", "Content-Type": type },
    body: bytes,
  });
  const json = (await res.json()) as { h?: string; error?: { message: string } };
  if (!res.ok || !json.h) throw new Error(`WhatsApp (subir imagen de ejemplo): ${json.error?.message ?? res.status}`);
  return json.h;
}
