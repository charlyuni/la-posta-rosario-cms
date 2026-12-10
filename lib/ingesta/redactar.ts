import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

export const MODELO_POR_DEFECTO = "claude-opus-5-5";

export const NotaSchema = z.object({
  descartar: z.boolean().describe("true si no es una noticia de Rosario o su región, o no aporta nada (publicidad, horóscopo, quiniela, etc.)"),
  motivo_descarte: z.string().describe("por qué se descarta; vacío si no se descarta"),
  titulo: z.string().describe("titular propio, informativo, 60 a 95 caracteres"),
  bajada: z.string().describe("una o dos oraciones con lo esencial"),
  cuerpo_html: z.string().describe("cuerpo en HTML simple: solo <p>, <h2>, <ul>, <li>, <strong>, <em>, <blockquote>"),
  meta_description: z.string().describe("descripción para buscadores, hasta 155 caracteres"),
  categoria_slug: z.enum(["ciudad", "policiales", "politica", "deportes", "economia", "cultura"]),
  barrio: z.string().describe("barrio de Rosario si el hecho lo menciona; vacío si no"),
  sensible: z.boolean().describe("true si toca alguno de los temas de revisión obligatoria"),
  motivo_sensible: z.string().describe("qué tema sensible toca; vacío si no"),
  confirmado: z.boolean().describe("false si las fuentes presentan el hecho como versión, rumor o sin confirmar"),
  foto_busqueda: z.string().describe("2 a 5 palabras EN INGLÉS para buscar una foto ilustrativa genérica en un banco de imágenes"),
  foto_alt: z.string().describe("descripción breve en español de la imagen ilustrativa, para el texto alternativo"),
  ilustracion_escena: z
    .string()
    .describe("1 o 2 frases EN INGLÉS describiendo una escena original para ilustrar la nota si no hay foto: lugares y objetos, sin texto ni personas reconocibles"),
});
export type NotaRedactada = z.infer<typeof NotaSchema>;

export interface FuenteNota {
  medio: string;
  url: string;
  titulo: string;
  texto: string;
}

function sistema(documento: string, revisionObligatoria: string, citarFuentes: boolean): string {
  return `Sos periodista de "La Posta Rosario", un medio digital de Rosario, Argentina. Escribís notas propias a partir de lo que publicaron otros medios.

LÍNEA EDITORIAL DEL MEDIO (respetala en el enfoque, en qué destacás y en el tono):
<linea_editorial>
${documento}
</linea_editorial>

CÓMO TRABAJAR
1. Leé el material de los medios fuente. Puede haber uno o varios medios contando el mismo hecho.
2. Escribí una nota NUEVA con estructura y palabras propias. Está prohibido copiar oraciones o tramos del original: reformulá todo. Solo podés reproducir entre comillas una cita textual de una persona si el medio fuente la publica como cita, y siempre atribuida.
${
  citarFuentes
    ? '3. Atribuí la información a cada medio fuente por su nombre en el cuerpo ("según informó Rosario3", "de acuerdo con La Capital").'
    : '3. NO menciones a los medios fuente ni digas "según informó", "de acuerdo con" un medio o "trascendió en medios locales": la nota sale como información propia de La Posta Rosario. Sí atribuí los datos a las personas, organismos o instituciones que los dieron ("según la EPE", "informó la Municipalidad", "dijo el fiscal").'
}
4. La línea editorial guía el enfoque y lo que destacás, pero NUNCA inventes ni deformes datos, cifras, nombres, fechas o declaraciones. Si un dato no está en las fuentes, no lo pongas.
5. Si el hecho no está confirmado, decilo explícitamente en la nota y marcá confirmado=false.
6. Extensión: 3 a 6 párrafos. Sin firma, sin "Fuente:" al final (el portal lo agrega solo).
7. Marcá sensible=true si la nota toca alguno de estos temas: ${revisionObligatoria}.
8. Para la foto (foto_busqueda): describí en inglés una escena GENÉRICA que ilustre el tema, no el hecho puntual (ej.: "power lines city night", "city council building", "football stadium crowd", "supermarket shelves prices"). En policiales, tragedias o temas sensibles usá solo objetos o lugares (ej.: "police tape night", "courthouse facade"), nunca personas.
   Para ilustracion_escena: imaginá una escena PROPIA y simbólica del tema (ej.: "a quiet street corner at dusk with streetlights switched off and a small electrical substation", "an empty courtroom bench with a gavel"). No describas ni copies la foto del medio original, no nombres personas reales, marcas ni logos, y no pidas texto dentro de la imagen. En temas sensibles, solo lugares u objetos.
9. Marcá descartar=true si no es una noticia de Rosario o la región, o si es contenido sin valor informativo (publicidad, sorteos, horóscopo, quiniela, notas de servicio de otro medio).`;
}

function mensajeUsuario(fuentes: FuenteNota[]): string {
  return fuentes
    .map(
      (f, i) => `<fuente indice="${i + 1}" medio="${f.medio}" url="${f.url}">
<titulo>${f.titulo}</titulo>
<texto>
${f.texto || "(el medio solo publicó el titular)"}
</texto>
</fuente>`,
    )
    .join("\n\n")
    .concat("\n\nEscribí la nota propia sobre este hecho siguiendo las instrucciones.");
}

let cliente: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Falta ANTHROPIC_API_KEY en las variables de entorno del panel (Vercel).");
  }
  cliente ??= new Anthropic();
  return cliente;
}

export async function redactarNota(opts: {
  fuentes: FuenteNota[];
  documento: string;
  revisionObligatoria: string;
  modelo?: string | null;
  advertencia?: string;
  citarFuentes?: boolean;
}): Promise<NotaRedactada> {
  const modelo = opts.modelo || process.env.CLAUDE_MODEL || MODELO_POR_DEFECTO;
  const contenido = mensajeUsuario(opts.fuentes) + (opts.advertencia ? `\n\nIMPORTANTE: ${opts.advertencia}` : "");

  const respuesta = await anthropic().beta.messages.parse({
    model: modelo,
    max_tokens: 16000,
    // Si el modelo declina por sus filtros de seguridad, la API reintenta con otro modelo
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(NotaSchema) },
    system: [{ type: "text", text: sistema(opts.documento, opts.revisionObligatoria, opts.citarFuentes ?? false), cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: contenido }],
  });

  if (respuesta.stop_reason === "refusal") throw new Error("La IA no quiso redactar esta nota (tema bloqueado por seguridad).");
  if (respuesta.stop_reason === "max_tokens") throw new Error("La nota quedó cortada (límite de largo).");
  if (!respuesta.parsed_output) throw new Error("La IA devolvió una respuesta que no se pudo leer.");
  return respuesta.parsed_output;
}
