// Foto ilustrativa desde Pexels (licencia libre, uso comercial permitido, sin
// obligación de crédito; igual lo mostramos). https://www.pexels.com/license/

export interface Foto {
  url: string;
  alt: string;
  credito: string;
  pagina: string;
}

interface PexelsFoto {
  id: number;
  url: string;
  alt?: string;
  photographer: string;
  src: { large2x?: string; large?: string; landscape?: string; original: string };
}

const PERSONAS = /\b(man|men|woman|women|person|people|boy|girl|child|children|kid|kids|portrait|face|crowd|baby|teen|couple|family|police ?officer|hombre|mujer|persona|personas|niño|niña|retrato)\b/i;

// Palabras demasiado genéricas para decidir si la foto tiene que ver con el tema
const GENERICAS = new Set(["city", "night", "view", "street", "urban", "photo", "image", "background", "close", "with", "from", "the", "and"]);

/** ¿La descripción de la foto comparte alguna palabra con lo que buscamos? */
export function coincide(consulta: string, alt: string): boolean {
  const texto = alt.toLowerCase();
  const claves = consulta
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERICAS.has(w));
  if (!claves.length) return texto.length > 0;
  return claves.some((w) => texto.includes(w.slice(0, Math.max(4, w.length - 2))));
}

export function hayClavePexels(): boolean {
  return Boolean(process.env.PEXELS_API_KEY);
}

export async function buscarFoto(
  consulta: string,
  opts: { evitarPersonas?: boolean; excluir?: Set<string> } = {},
): Promise<Foto | null> {
  const clave = process.env.PEXELS_API_KEY;
  if (!clave || !consulta.trim()) return null;
  const base = process.env.PEXELS_BASE_URL ?? "https://api.pexels.com";
  const u = new URL(`${base.replace(/\/$/, "")}/v1/search`);
  u.searchParams.set("query", consulta);
  u.searchParams.set("orientation", "landscape");
  u.searchParams.set("per_page", "15");
  const res = await fetch(u, { headers: { Authorization: clave }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Pexels respondió ${res.status}`);
  const datos = (await res.json()) as { photos?: PexelsFoto[] };
  for (const p of datos.photos ?? []) {
    const alt = p.alt ?? "";
    if (opts.evitarPersonas && PERSONAS.test(alt)) continue;
    // Sin buena coincidencia preferimos caer en la ilustración o la placa
    if (!coincide(consulta, alt)) continue;
    const url = p.src.large2x ?? p.src.large ?? p.src.original;
    if (opts.excluir?.has(url)) continue;
    return { url, alt, credito: `Foto: ${p.photographer} / Pexels`, pagina: p.url };
  }
  return null;
}
