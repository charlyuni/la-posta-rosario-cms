import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ArticleForm from "../article-form";
import { updateArticle, deleteArticle } from "../actions";
import Distribucion from "../distribucion";
import { Alert } from "@/components/ui";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { generarPortadaNota } from "../portada-actions";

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
      <ActionForm action={generarPortadaNota.bind(null, id)} className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-muted">
          {article.imagen_portada ? "¿Sin foto propia? Podés reemplazar la imagen por una placa con el titular." : "Esta nota no tiene imagen. Generá una placa con el titular y la marca del portal."}
        </p>
        <SubmitButton label={article.imagen_portada ? "Usar placa con el titular" : "Generar placa de portada"} pendingLabel="Generando…" variant="secondary" />
      </ActionForm>
      <Distribucion articleId={id} publicada={article.estado === "publicado"} />
      <ArticleForm action={boundUpdate} article={article} categories={categories ?? []} submitLabel="Guardar cambios" />
    </div>
  );
}
