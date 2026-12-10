// Lectura de medios: acepta un feed RSS/Atom o la portada del medio.
// Con la portada, busca el feed declarado (<link rel="alternate">), después el
// sitemap de noticias (robots.txt) y, si no hay nada, los links de notas de la portada.

export interface Novedad {
  titulo: string;
  url: string;
  resumen: string;
  fecha: string | null;
}

const UA = "Mozilla/5.0 (compatible; LaPostaRosarioBot/1.0; +lectura de titulares)";

export async function descargar(url: string, timeoutMs = 12_000): Promise<{ texto: string; tipo: string; url: string }> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  return { texto: await res.text(), tipo: res.headers.get("content-type") ?? "", url: res.url || url };
}

export function decodificar(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

export function sinTags(s: string): string {
  return decodificar(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function tag(bloque: string, nombre: string): string {
  const m = new RegExp(`<${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</${nombre}>`, "i").exec(bloque);
  return m ? sinTags(m[1]) : "";
}

export function esFeed(texto: string): boolean {
  const inicio = texto.slice(0, 600).toLowerCase();
  return inicio.includes("<rss") || inicio.includes("<feed") || inicio.includes("<rdf:rdf");
}

export function parsearFeed(xml: string): Novedad[] {
  const bloques = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: Novedad[] = [];
  for (const b of bloques) {
    const titulo = tag(b, "title");
    let url = tag(b, "link");
    if (!url) url = /<link[^>]*href=["']([^"']+)["']/i.exec(b)?.[1] ?? "";
    const resumen = tag(b, "description") || tag(b, "summary") || tag(b, "content:encoded") || tag(b, "content");
    const fecha = tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date");
    if (titulo && url) out.push({ titulo, url: url.trim(), resumen: resumen.slice(0, 600), fecha: fechaISO(fecha) });
  }
  return out;
}

/** Sitemap de noticias (Google News): <url><loc>..</loc><news:title>..</news:title>... */
export function parsearSitemapNoticias(xml: string): Novedad[] {
  const out: Novedad[] = [];
  for (const b of xml.match(/<url>[\s\S]*?<\/url>/gi) ?? []) {
    const url = tag(b, "loc");
    const titulo = tag(b, "news:title");
    const fecha = tag(b, "news:publication_date") || tag(b, "lastmod");
    if (url && titulo) out.push({ titulo, url, resumen: "", fecha: fechaISO(fecha) });
  }
  return out;
}

function fechaISO(s: string): string | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function absoluta(href: string, base: string): string | null {
  try {
    return new URL(decodificar(href), base).toString();
  } catch {
    return null;
  }
}

/** Feeds declarados en el <head> de una página. */
export function feedsDeclarados(html: string, base: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const l = m[0];
    if (!/rel=["']?alternate/i.test(l) || !/(rss|atom)\+xml/i.test(l)) continue;
    const href = /href=["']([^"']+)["']/i.exec(l)?.[1];
    const abs = href && absoluta(href, base);
    if (abs) out.push(abs);
  }
  return [...new Set(out)];
}

/** Último recurso: links a notas en la portada (mismo dominio, ruta larga con guiones). */
export function linksDeNotas(html: string, base: string): Novedad[] {
  const host = new URL(base).hostname.replace(/^www\./, "");
  const vistos = new Map<string, Novedad>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absoluta(m[1], base);
    if (!url) continue;
    const u = new URL(url);
    if (u.hostname.replace(/^www\./, "") !== host) continue;
    const ultimo = u.pathname.split("/").filter(Boolean).pop() ?? "";
    // Las notas suelen tener un slug con 4+ palabras separadas por guiones
    if (ultimo.split("-").length < 4) continue;
    const titulo = sinTags(m[2]);
    const limpio = `${u.origin}${u.pathname}`;
    const previo = vistos.get(limpio);
    if (!previo || titulo.length > previo.titulo.length) {
      vistos.set(limpio, { titulo: titulo || ultimo.replace(/-/g, " "), url: limpio, resumen: "", fecha: null });
    }
  }
  return [...vistos.values()].filter((n) => n.titulo.length >= 20);
}

/** Devuelve las novedades de una fuente y cómo se obtuvieron. */
export async function leerFuente(url: string): Promise<{ novedades: Novedad[]; metodo: string }> {
  const pag = await descargar(url);
  if (esFeed(pag.texto)) return { novedades: parsearFeed(pag.texto), metodo: "feed" };

  for (const feed of feedsDeclarados(pag.texto, pag.url).slice(0, 2)) {
    try {
      const f = await descargar(feed);
      const items = parsearFeed(f.texto);
      if (items.length) return { novedades: items, metodo: `feed ${feed}` };
    } catch {
      /* probar el siguiente método */
    }
  }

  try {
    const origen = new URL(pag.url).origin;
    const robots = await descargar(`${origen}/robots.txt`, 6_000);
    const sitemaps = [...robots.texto.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]).filter((s) => /news|noticias/i.test(s));
    for (const sm of sitemaps.slice(0, 2)) {
      const x = await descargar(sm);
      const items = parsearSitemapNoticias(x.texto);
      if (items.length) return { novedades: items, metodo: `sitemap ${sm}` };
    }
  } catch {
    /* sin robots o sin sitemap de noticias */
  }

  return { novedades: linksDeNotas(pag.texto, pag.url), metodo: "portada" };
}

/** Texto de una nota: primero el articleBody del JSON-LD, si no los <p> del <article>. */
export function extraerTextoNota(html: string): { titulo: string; texto: string } {
  let titulo = "";
  let texto = "";
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const datos = JSON.parse(m[1].trim());
      const lista = Array.isArray(datos) ? datos : datos["@graph"] ?? [datos];
      for (const d of lista) {
        if (d && typeof d === "object" && typeof d.articleBody === "string" && d.articleBody.length > texto.length) {
          texto = sinTags(d.articleBody);
          titulo = typeof d.headline === "string" ? d.headline : titulo;
        }
      }
    } catch {
      /* JSON-LD inválido */
    }
  }
  if (!titulo) {
    titulo = sinTags(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? "");
  }
  if (texto.length < 400) {
    const zona = /<article[\s\S]*?<\/article>/i.exec(html)?.[0] ?? html;
    const parrafos = [...zona.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((p) => sinTags(p[1])).filter((p) => p.length > 60);
    const candidato = parrafos.join("\n");
    if (candidato.length > texto.length) texto = candidato;
  }
  if (texto.length < 200) {
    const desc = /<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
    if (desc) texto = [texto, sinTags(desc)].filter(Boolean).join("\n");
  }
  return { titulo, texto: texto.slice(0, 8000) };
}
