// Ilustración original generada con IA (OpenAI Images) cuando el banco de fotos
// no tiene nada que coincida con el tema. Estilo propio, no fotorrealista, sin
// texto ni personas reconocibles. Se publica con la leyenda "Ilustración".

import { subirImagen } from "./imagen";

export const CREDITO_ILUSTRACION = "Ilustración generada con IA";

export function hayClaveIlustraciones(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

/** Estilo fijo de la casa: todas las ilustraciones se ven parecidas entre sí. */
export function promptIlustracion(escena: string, opts: { sinPersonas?: boolean; colorAcento?: string | null } = {}): string {
  const acento = opts.colorAcento ? ` and a ${opts.colorAcento} accent color` : " and a warm orange accent color";
  return [
    "Original editorial illustration for a local news website in Rosario, Argentina.",
    `Flat vector style with soft grain texture, simple geometric shapes, limited palette of deep navy, off-white${acento}.`,
    "Not photorealistic. No text, no letters, no numbers, no logos, no brand names, no watermarks.",
    opts.sinPersonas
      ? "No human figures at all: show only places and objects."
      : "If people appear they must be small, faceless, anonymous silhouettes, never real or recognizable individuals.",
    `Scene: ${escena.trim()}`,
  ].join(" ");
}

/** Genera la ilustración, la sube al bucket de portadas y devuelve la URL pública (o null sin clave). */
export async function generarIlustracion(
  slug: string,
  escena: string,
  opts: { sinPersonas?: boolean; colorAcento?: string | null } = {},
): Promise<string | null> {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave || !escena.trim()) return null;
  const base = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const res = await fetch(`${base.replace(/\/$/, "")}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2.6-flare",
      prompt: promptIlustracion(escena, opts),
      size: "1536x1024",
      quality: process.env.OPENAI_IMAGE_QUALITY ?? "medium",
      n: 1,
    }),
    signal: AbortSignal.timeout(120_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    throw new Error(`OpenAI Images respondió ${res.status}: ${detalle.slice(0, 200)}`);
  }
  const datos = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
  const img = datos.data?.[0];
  let bytes: Buffer | null = null;
  if (img?.b64_json) bytes = Buffer.from(img.b64_json, "base64");
  else if (img?.url) bytes = Buffer.from(await (await fetch(img.url, { signal: AbortSignal.timeout(30_000) })).arrayBuffer());
  if (!bytes?.length) throw new Error("OpenAI Images no devolvió imagen.");
  const tipo = bytes.subarray(1, 4).toString() === "PNG" ? "png" : bytes.subarray(8, 12).toString() === "WEBP" ? "webp" : "jpeg";
  return subirImagen(`${slug}-ilustracion.${tipo === "jpeg" ? "jpg" : tipo}`, bytes, `image/${tipo}`);
}
