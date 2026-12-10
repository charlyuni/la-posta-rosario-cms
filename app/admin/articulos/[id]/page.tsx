import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ArticleForm from "../article-form";
import { updateArticle, deleteArticle } from "../actions";
import Distribucion from "../distribucion";
import { Alert } from "@/components/ui";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { buscarFotoNota, generarIlustracionNota, generarPortadaNota } from "../portada-actions";

export default async function EditarArticuloPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: { promocion?: string };
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: article }, { data: categories, error }] = await Promise.all([
    supabase.from("articles").select("*").eq("id", id).single(),
    supabase.from("categories").select("*").order("orden"),
  ]);

  if (!article) notFound();

  const boundUpdate = updateArticle.bind(null, id);
  const boundDelete = deleteArticle.bind(null, id);

  return (
    <div>
      <div className="mb-6 flex items-start justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-accent2">Notas</p>
          <h1 className="mt-0.5 font-serif text-2xl font-bold text-ink">Editar nota</h1>
        </div>
        <form action={boundDelete}>
          <button type="submit" className="focus-ring text-sm text-danger hover:underline">
            Eliminar
          </button>
        </form>
      </div>
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          No se pudieron cargar las categorías: {error.code} - {error.message}
        </p>
      )}
      {searchParams.promocion === "ok" && (
        <div className="mb-4">
          <Alert kind="ok">Campaña creada. Revisala abajo, en Distribución.</Alert>
        </div>
      )}
      <div className="card mb-6 flex flex-col gap-3 p-4">
        <p className="font-mono text-xs uppercase tracking-wide text-accent2">Imágenes</p>
        {article.imagen_portada && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={article.imagen_portada} alt={article.alt_imagen ?? ""} className="max-h-48 w-auto self-start rounded" />
        )}
        {article.credito_imagen && <p className="font-mono text-xs text-muted">{article.credito_imagen}</p>}
        <ActionForm action={buscarFotoNota.bind(null, id)} className="flex flex-wrap items-center gap-2">
          <input name="consulta" placeholder="Foto a buscar (ej.: city bus, stadium night)" className="field w-72" />
          <SubmitButton label="Buscar foto" pendingLabel="Buscando…" variant="secondary" />
        </ActionForm>
        <ActionForm action={generarIlustracionNota.bind(null, id)} className="flex flex-wrap items-center gap-2">
          <input name="escena" placeholder="Escena para ilustrar (ej.: parada de colectivos de noche)" className="field w-72" />
          <SubmitButton label="Generar ilustración" pendingLabel="Dibujando… (hasta 1 min)" variant="secondary" />
        </ActionForm>
        <ActionForm action={generarPortadaNota.bind(null, id)} className="flex flex-wrap items-center gap-2">
          <SubmitButton label={article.imagen_redes ? "Regenerar placa para redes" : "Generar placa para redes"} pendingLabel="Generando…" variant="secondary" />
          {article.imagen_redes && (
            <a href={article.imagen_redes} target="_blank" rel="noreferrer" className="font-mono text-xs text-accent">
              ver placa
            </a>
          )}
        </ActionForm>
      </div>
      <Distribucion articleId={id} publicada={article.estado === "publicado"} />
      <ArticleForm action={boundUpdate} article={article} categories={categories ?? []} submitLabel="Guardar cambios" />
    </div>
  );
}
