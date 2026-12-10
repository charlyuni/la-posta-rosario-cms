import { createAdminClient } from "@/lib/supabase/admin";
import { articleUrl, loadMetaConfig, loadSiteConfig, truncar } from "@/lib/meta/config";
import { errorMessage } from "@/lib/meta/graph";
import { publishPageLink } from "@/lib/meta/facebook";
import { publishInstagramPhoto } from "@/lib/meta/instagram";
import { postTweet, twitterCredentials } from "./twitter";
import { crearPlacaInstagram } from "@/lib/ingesta/imagen";
import type { Article, PlataformaSocial } from "@/lib/types";

export interface ResultadoPublicacion {
  plataforma: PlataformaSocial;
  ok: boolean;
  omitido?: string;
  id?: string;
  url?: string;
  error?: string;
}

/**
 * Publica una nota en las redes configuradas y deja registro en social_posts_log.
 * Por defecto no repite una plataforma donde la nota ya salió bien; `forzar` lo permite.
 */
export async function publicarNota(
  articleId: string,
  opciones: { plataformas?: PlataformaSocial[]; forzar?: boolean } = {}
): Promise<ResultadoPublicacion[]> {
  const db = createAdminClient();
  const [site, meta] = await Promise.all([loadSiteConfig(db), loadMetaConfig(db)]);

  const { data: article, error } = await db
    .from("articles")
    .select("*, categories ( slug, nombre, color )")
    .eq("id", articleId)
    .single();
  if (error || !article) throw new Error(`No se encontró la nota: ${error?.message ?? articleId}`);
  const nota = article as Article & { categories: { slug: string; nombre: string; color: string | null } | null };
  if (nota.estado !== "publicado") throw new Error("La nota tiene que estar publicada para salir en redes.");

  const url = articleUrl(site, nota.categories?.slug, nota.slug);
  const plataformas = opciones.plataformas ?? ["facebook", "instagram", "twitter"];

  const { data: previos } = await db
    .from("social_posts_log")
    .select("plataforma")
    .eq("article_id", articleId)
    .eq("estado", "publicado");
  const yaPublicadas = new Set((previos ?? []).map((p) => p.plataforma as PlataformaSocial));

  const resultados: ResultadoPublicacion[] = [];

  async function intentar(plataforma: PlataformaSocial, fn: () => Promise<{ id: string; url?: string }>) {
    if (yaPublicadas.has(plataforma) && !opciones.forzar) {
      resultados.push({ plataforma, ok: true, omitido: "ya publicada" });
      return;
    }
    try {
      const r = await fn();
      await db.from("social_posts_log").insert({
        article_id: articleId,
        plataforma,
        estado: "publicado",
        post_id_externo: r.id,
        url_externo: r.url ?? null,
        intentos: 1,
      });
      resultados.push({ plataforma, ok: true, id: r.id, url: r.url });
    } catch (err) {
      const msg = errorMessage(err);
      await db.from("social_posts_log").insert({ article_id: articleId, plataforma, estado: "error", error: msg, intentos: 1 });
      resultados.push({ plataforma, ok: false, error: msg });
    }
  }

  if (plataformas.includes("facebook")) {
    if (!meta.page_id) resultados.push({ plataforma: "facebook", ok: false, omitido: "Falta el ID de la Página en Meta" });
    else if (!meta.publicar_facebook && !opciones.plataformas) resultados.push({ plataforma: "facebook", ok: true, omitido: "desactivado" });
    else {
      const mensaje = [nota.titulo, nota.bajada].filter(Boolean).join("\n\n");
      await intentar("facebook", () => publishPageLink(meta.page_id!, mensaje, url));
    }
  }

  if (plataformas.includes("instagram")) {
    if (!meta.instagram_user_id) resultados.push({ plataforma: "instagram", ok: false, omitido: "Falta el ID de Instagram en Meta" });
    else if (!meta.publicar_instagram && !opciones.plataformas) resultados.push({ plataforma: "instagram", ok: true, omitido: "desactivado" });
    else {
      const caption = truncar(
        [nota.titulo, nota.bajada, "Nota completa: link en el primer comentario y en la bio.", meta.hashtags].filter(Boolean).join("\n\n"),
        2200
      );
      await intentar("instagram", async () => {
        // Placa vertical 4:5 en JPG, hecha en el momento con la marca del portal
        const imagen = await crearPlacaInstagram(nota.slug, {
          titulo: nota.titulo,
          seccion: nota.categories?.nombre ?? "Rosario",
          colorSeccion: nota.categories?.color,
          nombrePortal: site.nombre_portal,
          colorFondo: site.color_tinta,
          colorTexto: site.color_papel,
          colorAcento: site.color_acento,
        });
        return publishInstagramPhoto(meta.instagram_user_id!, `${imagen}?v=${Date.now().toString(36)}`, caption, `Nota completa 👉 ${url}`);
      });
    }
  }

  if (plataformas.includes("twitter")) {
    const creds = twitterCredentials();
    if (creds) await intentar("twitter", () => postTweet(truncar(`${nota.titulo}\n\n${url}`, 280), creds));
    else if (opciones.plataformas?.includes("twitter")) resultados.push({ plataforma: "twitter", ok: false, omitido: "Sin credenciales de X" });
  }

  return resultados;
}
