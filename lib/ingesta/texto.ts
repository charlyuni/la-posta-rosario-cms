// Utilidades de texto: agrupar titulares del mismo hecho y medir cuánto se parece
// la nota reescrita al original (para no publicar algo copiado).

const VACIAS = new Set(
  "a al ante bajo con contra de del desde durante e el en entre es esta este fue ha hay la las le les lo los mas más me mi no o para pero por que qué se sin sobre su sus tras un una uno unos unas y ya como cómo cuando dónde donde fue ser son tiene van".split(
    " ",
  ),
);

export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function palabrasClave(s: string): Set<string> {
  return new Set(
    normalizar(s)
      .split(" ")
      .filter((w) => w.length > 2 && !VACIAS.has(w)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Agrupa elementos cuyos titulares comparten suficientes palabras clave (mismo hecho en distintos medios). */
export function agruparPorHecho<T extends { titulo: string }>(items: T[], umbral = 0.34): T[][] {
  const grupos: { claves: Set<string>; items: T[] }[] = [];
  for (const it of items) {
    const claves = palabrasClave(it.titulo);
    const g = grupos.find((gr) => jaccard(gr.claves, claves) >= umbral);
    if (g) {
      g.items.push(it);
      for (const c of claves) g.claves.add(c);
    } else {
      grupos.push({ claves, items: [it] });
    }
  }
  return grupos.map((g) => g.items);
}

function tejas(s: string, n: number): Set<string> {
  const w = normalizar(s).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}

/**
 * Proporción de secuencias de 6 palabras de la nota nueva que aparecen tal cual en el original.
 * 0 = nada copiado; por encima de ~0.12 ya hay frases copiadas.
 */
export function proporcionCopiada(nueva: string, original: string, n = 6): number {
  const a = tejas(nueva, n);
  if (!a.size) return 0;
  const b = tejas(original, n);
  let comunes = 0;
  for (const x of a) if (b.has(x)) comunes++;
  return comunes / a.size;
}

export function slugify(titulo: string): string {
  const s = normalizar(titulo).replace(/ñ/g, "n").replace(/\s+/g, "-");
  if (s.length <= 90) return s;
  const corto = s.slice(0, 90);
  return corto.slice(0, corto.lastIndexOf("-")) || corto;
}
