import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/meta/graph";
import { descargar, extraerTextoNota, leerFuente, type Novedad } from "./fuentes";
import { agruparPorHecho, jaccard, palabrasClave, proporcionCopiada, slugify } from "./texto";
import { redactarNota, type FuenteNota, type NotaRedactada } from "./redactar";
import { crearPortada, type DatosTarjeta } from "./imagen";
import { buscarFoto, type Foto } from "./foto";
import { generarIlustracion, CREDITO_ILUSTRACION } from "./ilustracion";

export const UMBRAL_COPIA = 0.12;
const HORAS_VIGENCIA = 24;
const MAX_POR_FUENTE = 15;

interface ItemNuevo extends Novedad {
  id: string;
  source_id: string;
  medio: string;
}

export interface ResultadoFuente {
  medio: string;
  metodo?: string;
  leidas: number;
  nuevas: number;
  ejemplos?: string[];
  error?: string;
}

export interface ResultadoNota {
  titulo: string;
  estado: "publicado" | "revision" | "descartado" | "error";
  motivo?: string;
  medios: string[];
  slug?: string;
}

export interface ResultadoIngesta {
  pausada?: boolean;
  prueba?: boolean;
  fuentes: ResultadoFuente[];
  notas: ResultadoNota[];
  inicio: string;
  fin?: string;
}

function esReciente(fecha: string | null): boolean {
  if (!fecha) return true;
  return Date.now() - new Date(fecha).getTime() < HORAS_VIGENCIA * 3600_000;
}

function textoPlano(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function listaMedios(medios: string[]): string {
  return medios.length <= 1 ? (medios[0] ?? "") : `${medios.slice(0, -1).join(", ")} y ${medios[medios.length - 1]}`;
}

/** Lee los medios, agrupa por hecho, redacta con IA y publica (o deja en revisión). */
export async function ejecutarIngesta(opts: { forzar?: boolean; prueba?: boolean } = {}): Promise<ResultadoIngesta> {
  const db = createAdminClient();
  const res: ResultadoIngesta = { fuentes: [], notas: [], inicio: new Date().toISOString(), prueba: opts.prueba };

  const { data: cfg, error: eCfg } = await db.from("editorial_config").select("*").eq("id", 1).single();
  if (eCfg || !cfg) throw new Error(`No se pudo leer la línea editorial: ${eCfg?.message ?? "falta la fila"}`);
  if (!cfg.ingesta_activa && !opts.forzar && !opts.prueba) return { ...res, pausada: true };

  const { data: fuentes } = await db.from("sources").select("id, nombre, url, tipo").eq("activo", true).in("tipo", ["rss", "portada"]);

  // 1) Leer cada medio y quedarse con lo nuevo
  const nuevos: ItemNuevo[] = [];
  await Promise.all(
    (fuentes ?? []).map(async (f) => {
      const r: ResultadoFuente = { medio: f.nombre, leidas: 0, nuevas: 0 };
      res.fuentes.push(r);
      try {
        const { novedades, metodo } = await leerFuente(f.url);
        r.metodo = metodo;
        const recientes = novedades.filter((n) => esReciente(n.fecha)).slice(0, MAX_POR_FUENTE);
        r.leidas = recientes.length;
        r.ejemplos = recientes.slice(0, 3).map((n) => n.titulo);
        if (!recientes.length) return;

        const { data: vistos } = await db.from("ingest_items").select("url").in("url", recientes.map((n) => n.url));
        const yaVistos = new Set((vistos ?? []).map((v) => v.url));
        const frescos = recientes.filter((n) => !yaVistos.has(n.url));
        r.nuevas = frescos.length;
        if (opts.prueba || !frescos.length) return;

        const { data: insertados, error } = await db
          .from("ingest_items")
          .upsert(
            frescos.map((n) => ({ source_id: f.id, url: n.url, titulo: n.titulo, resumen: n.resumen || null, publicado_origen: n.fecha })),
            { onConflict: "url", ignoreDuplicates: true },
          )
          .select("id, url");
        if (error) throw new Error(error.message);
        const idPorUrl = new Map((insertados ?? []).map((i) => [i.url, i.id]));
        for (const n of frescos) {
          const id = idPorUrl.get(n.url);
          if (id) nuevos.push({ ...n, id, source_id: f.id, medio: f.nombre });
        }
      } catch (err) {
        r.error = errorMessage(err);
      }
    }),
  );

  if (opts.prueba) return { ...res, fin: new Date().toISOString() };

  // 2) Agrupar por hecho y descartar lo que ya publicamos en las últimas 48 h
  const desde = new Date(Date.now() - 48 * 3600_000).toISOString();
  const { data: recientes } = await db.from("articles").select("titulo").gte("creado_en", desde);
  const titulosPublicados = (recientes ?? []).map((a) => palabrasClave(a.titulo));

  const repetidos: string[] = [];
  const grupos = agruparPorHecho(nuevos)
    .filter((g) => {
      const repetido = titulosPublicados.some((t) => g.some((i) => jaccard(t, palabrasClave(i.titulo)) >= 0.34));
      if (repetido) repetidos.push(...g.map((i) => i.id));
      return !repetido;
    })
    // Primero los hechos que cubren más medios
    .sort((a, b) => new Set(b.map((i) => i.medio)).size - new Set(a.map((i) => i.medio)).size);

  if (repetidos.length) {
    await db.from("ingest_items").update({ estado: "descartado", motivo: "ya cubierto por una nota reciente" }).in("id", repetidos);
  }

  const elegidos = grupos.slice(0, cfg.max_notas_por_corrida);
  // Lo que no entra en esta corrida queda como "nuevo" y se reconsidera solo si vuelve a aparecer;
  // lo marcamos descartado para no acumular.
  const sobrantes = grupos.slice(cfg.max_notas_por_corrida).flat();
  if (sobrantes.length) {
    await db.from("ingest_items").update({ estado: "descartado", motivo: "fuera del cupo de la corrida" }).in("id", sobrantes.map((i) => i.id));
  }

  const { data: categorias } = await db.from("categories").select("id, slug, nombre, color");
  const catPorSlug = new Map((categorias ?? []).map((c) => [c.slug, c]));
  const { data: sitio } = await db.from("site_config").select("nombre_portal, color_tinta, color_papel, color_acento").eq("id", 1).maybeSingle();
  const marca: Partial<DatosTarjeta> = {
    nombrePortal: sitio?.nombre_portal ?? undefined,
    colorFondo: sitio?.color_tinta ?? undefined,
    colorTexto: sitio?.color_papel ?? undefined,
    colorAcento: sitio?.color_acento ?? undefined,
  };

  // 3) Redactar y publicar cada hecho (en paralelo)
  // Fotos usadas en la última semana, para no repetir
  const semana = new Date(Date.now() - 7 * 86400_000).toISOString();
  const { data: usadas } = await db.from("articles").select("imagen_portada").gte("creado_en", semana);
  const fotosUsadas = new Set((usadas ?? []).map((a) => String(a.imagen_portada ?? "")).filter(Boolean));

  res.notas = await Promise.all(elegidos.map((grupo) => procesarGrupo(grupo, cfg, catPorSlug, marca, fotosUsadas)));

  res.fin = new Date().toISOString();
  await db.from("editorial_config").update({ ultima_corrida: res.fin, ultimo_resultado: res }).eq("id", 1);
  return res;
}

async function procesarGrupo(
  grupo: ItemNuevo[],
  cfg: { documento: string; revision_obligatoria: string; modelo: string | null; publicar_automatico: boolean; citar_fuentes?: boolean | null },
  catPorSlug: Map<string, { id: string; nombre: string; color: string | null }>,
  marca: Partial<DatosTarjeta>,
  fotosUsadas: Set<string>,
): Promise<ResultadoNota> {
  const db = createAdminClient();
  const ids = grupo.map((i) => i.id);
  const medios = [...new Set(grupo.map((i) => i.medio))];
  const citar = cfg.citar_fuentes === true;
  try {
    // Texto completo de cada nota fuente (máximo 3 por hecho)
    const fuentes: FuenteNota[] = await Promise.all(
      grupo.slice(0, 3).map(async (it) => {
        try {
          const pag = await descargar(it.url);
          const { texto } = extraerTextoNota(pag.texto);
          return { medio: it.medio, url: it.url, titulo: it.titulo, texto: texto || it.resumen };
        } catch {
          return { medio: it.medio, url: it.url, titulo: it.titulo, texto: it.resumen };
        }
      }),
    );
    const original = fuentes.map((f) => `${f.titulo} ${f.texto}`).join(" ");

    let nota: NotaRedactada = await redactarNota({ fuentes, documento: cfg.documento, revisionObligatoria: cfg.revision_obligatoria, modelo: cfg.modelo, citarFuentes: citar });
    let copia = proporcionCopiada(textoPlano(nota.cuerpo_html), original);
    if (!nota.descartar && copia > UMBRAL_COPIA) {
      nota = await redactarNota({
        fuentes,
        documento: cfg.documento,
        revisionObligatoria: cfg.revision_obligatoria,
        modelo: cfg.modelo,
        citarFuentes: citar,
        advertencia: "Tu versión anterior repetía frases textuales del original. Reescribí con palabras completamente propias.",
      });
      copia = proporcionCopiada(textoPlano(nota.cuerpo_html), original);
    }

    if (nota.descartar) {
      await db.from("ingest_items").update({ estado: "descartado", motivo: nota.motivo_descarte || "no es noticia local" }).in("id", ids);
      return { titulo: grupo[0].titulo, estado: "descartado", motivo: nota.motivo_descarte, medios };
    }

    // Regla de publicación automática
    const motivos: string[] = [];
    if (!cfg.publicar_automatico) motivos.push("publicación automática apagada");
    if (nota.sensible) motivos.push(`tema sensible: ${nota.motivo_sensible || "sí"}`);
    if (!nota.confirmado) motivos.push("hecho sin confirmar");
    if (copia > UMBRAL_COPIA) motivos.push(`se parece demasiado al original (${Math.round(copia * 100)}%)`);
    const estado = motivos.length ? "revision" : "publicado";

    const creditos = grupo
      .filter((it, i, arr) => arr.findIndex((x) => x.medio === it.medio) === i)
      .map((it) => `<a href="${escapar(it.url)}" rel="nofollow noopener" target="_blank">${escapar(it.medio)}</a>`);
    // Con convenios con los medios no se cita el origen en la nota publicada
    const cuerpo = citar ? `${nota.cuerpo_html}\n<p><em>Con información de ${listaMedios(creditos)}.</em></p>` : nota.cuerpo_html;

    // Slug único
    let slug = slugify(nota.titulo);
    const { data: existe } = await db.from("articles").select("id").eq("slug", slug).maybeSingle();
    if (existe) slug = `${slug}-${Date.now().toString(36)}`;

    // Placa con el titular (para redes) y foto ilustrativa del banco libre (para el portal)
    const categoria = catPorSlug.get(nota.categoria_slug);
    let placa: string | null = null;
    try {
      placa = await crearPortada(slug, { ...marca, titulo: nota.titulo, seccion: categoria?.nombre ?? "Rosario", colorSeccion: categoria?.color });
    } catch (err) {
      console.error("placa", errorMessage(err));
    }
    // Portada: 1) foto libre que coincida con el tema, 2) ilustración original con IA, 3) la placa
    const evitarPersonas = nota.sensible || nota.categoria_slug === "policiales";
    let foto: Foto | null = null;
    try {
      foto = await buscarFoto(nota.foto_busqueda, { evitarPersonas, excluir: fotosUsadas });
      if (foto) fotosUsadas.add(foto.url);
    } catch (err) {
      console.error("foto", errorMessage(err));
    }
    let ilustracion: string | null = null;
    if (!foto) {
      try {
        ilustracion = await generarIlustracion(slug, nota.ilustracion_escena, { sinPersonas: evitarPersonas, colorAcento: marca.colorAcento });
      } catch (err) {
        console.error("ilustracion", errorMessage(err));
      }
    }
    const portada = foto
      ? { url: foto.url, alt: nota.foto_alt || foto.alt || "Imagen ilustrativa", credito: `${foto.credito} (imagen ilustrativa)` }
      : ilustracion
        ? { url: ilustracion, alt: nota.foto_alt || "Ilustración", credito: CREDITO_ILUSTRACION }
        : placa
          ? { url: placa, alt: `Placa con el titular: ${nota.titulo}`, credito: null }
          : { url: null, alt: null, credito: null };

    const ahora = new Date().toISOString();
    const fila: Record<string, unknown> = {
        titulo: nota.titulo,
        slug,
        bajada: nota.bajada,
        cuerpo_html: cuerpo,
        categoria_id: categoria?.id ?? null,
        imagen_portada: portada.url,
        alt_imagen: portada.alt,
        credito_imagen: portada.credito,
        imagen_redes: placa,
        mostrar_fuente: citar,
        barrio: nota.barrio || null,
        autor: "Redacción",
        estado,
        publicado_en: estado === "publicado" ? ahora : null,
        fuente_original_url: grupo[0].url,
        fuente_nombre: listaMedios(medios),
        generado_por_ia: true,
        meta_title: nota.titulo.slice(0, 95),
        meta_description: nota.meta_description.slice(0, 160),
      };
    let { data: art, error } = await db.from("articles").insert(fila).select("id").single();
    if (error && /credito_imagen|imagen_redes|mostrar_fuente/.test(error.message)) {
      // Faltan migraciones 0005/0006: guardamos la nota igual, sin esas columnas
      const { credito_imagen: _c, imagen_redes: _r, mostrar_fuente: _m, ...sinNuevas } = fila;
      ({ data: art, error } = await db.from("articles").insert(sinNuevas).select("id").single());
    }
    if (error || !art) throw new Error(error?.message ?? "No se guardó la nota.");

    await db.from("ingest_items").update({ estado, motivo: motivos.join("; ") || null, article_id: art.id }).in("id", ids);
    return { titulo: nota.titulo, estado, motivo: motivos.join("; ") || undefined, medios, slug };
  } catch (err) {
    const motivo = errorMessage(err);
    await db.from("ingest_items").update({ estado: "error", motivo }).in("id", ids);
    return { titulo: grupo[0].titulo, estado: "error", motivo, medios };
  }
}
