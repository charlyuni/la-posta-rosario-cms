import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, Badge, Field, PageHeader, Section, fecha } from "@/components/ui";
import { MODELO_POR_DEFECTO } from "@/lib/ingesta/redactar";
import { cambiarInterruptor, correrAhora, guardarEditorial } from "./actions";

export const dynamic = "force-dynamic";
// "Correr ahora" puede tardar (lee los medios y redacta con IA)
export const maxDuration = 300;

const TONO: Record<string, "ok" | "warn" | "error" | "muted"> = {
  publicado: "ok",
  revision: "warn",
  error: "error",
  descartado: "muted",
  nuevo: "muted",
};

export default async function EditorialPage() {
  const supabase = await createClient();
  const [{ data: cfg, error }, { data: items }, { data: fuentes }] = await Promise.all([
    supabase.from("editorial_config").select("*").eq("id", 1).maybeSingle(),
    supabase
      .from("ingest_items")
      .select("id, titulo, url, estado, motivo, creado_en, article_id, sources ( nombre )")
      .order("creado_en", { ascending: false })
      .limit(40),
    supabase.from("sources").select("nombre, url, activo").in("tipo", ["rss", "portada"]),
  ]);

  if (error || !cfg) {
    return (
      <div>
        <PageHeader kicker="Automatización" title="Línea editorial y escucha de medios" />
        <Alert>
          Falta instalar esta función en la base de datos ({error?.message ?? "no existe la configuración"}). Corré la migración{" "}
          <code className="font-mono">0004_escucha_editorial.sql</code> en el SQL Editor de Supabase.
        </Alert>
      </div>
    );
  }

  const sinClave = !process.env.ANTHROPIC_API_KEY;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader kicker="Automatización" title="Línea editorial y escucha de medios">
        Cada 20 minutos el sistema lee {fuentes?.filter((f) => f.activo).map((f) => f.nombre).join(", ") || "los medios cargados en Fuentes"}, agrupa
        los titulares que cuentan el mismo hecho y escribe una nota propia con IA siguiendo este documento. Siempre cita a los
        medios de origen y nunca usa sus fotos.
      </PageHeader>

      {sinClave && (
        <Alert>
          Falta la clave de IA: cargá <code className="font-mono">ANTHROPIC_API_KEY</code> en Vercel (tipo Secret) y volvé a desplegar. Sin
          eso la escucha solo puede leer titulares.
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card flex items-center justify-between gap-4 p-5">
          <div>
            <p className="font-medium text-ink">Escucha automática</p>
            <p className="text-sm text-muted">{cfg.ingesta_activa ? "Encendida: corre cada 20 minutos." : "Pausada: no lee ni publica nada."}</p>
          </div>
          <form action={cambiarInterruptor.bind(null, "ingesta_activa", !cfg.ingesta_activa)}>
            <SubmitButton label={cfg.ingesta_activa ? "Pausar" : "Encender"} variant={cfg.ingesta_activa ? "danger" : "primary"} />
          </form>
        </div>
        <div className="card flex items-center justify-between gap-4 p-5">
          <div>
            <p className="font-medium text-ink">Publicación</p>
            <p className="text-sm text-muted">
              {cfg.publicar_automatico ? "Automática (los temas sensibles van a revisión)." : "Todo queda en revisión para aprobar a mano."}
            </p>
          </div>
          <form action={cambiarInterruptor.bind(null, "publicar_automatico", !cfg.publicar_automatico)}>
            <SubmitButton label={cfg.publicar_automatico ? "Pasar a revisión" : "Publicar solo"} variant="secondary" />
          </form>
        </div>
        <div className="card flex items-center justify-between gap-4 p-5 md:col-span-2">
          <div>
            <p className="font-medium text-ink">Citar a los medios de origen</p>
            <p className="text-sm text-muted">
              {cfg.citar_fuentes
                ? "Sí: la nota menciona a los medios y suma \"Con información de…\" al final."
                : "No: la nota sale como propia. El medio de origen queda registrado solo en el panel, para la redacción."}
            </p>
          </div>
          <form action={cambiarInterruptor.bind(null, "citar_fuentes", !cfg.citar_fuentes)}>
            <SubmitButton label={cfg.citar_fuentes ? "Dejar de citar" : "Citar medios"} variant="secondary" />
          </form>
        </div>
      </div>

      <Section title="Probar ahora">
        <p className="text-sm text-muted">
          Última corrida: {fecha(cfg.ultima_corrida)}. &quot;Probar lectura&quot; solo revisa que se puedan leer los medios (no usa IA ni publica).
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <ActionForm action={correrAhora} className="flex flex-col gap-2">
            <input type="hidden" name="modo" value="prueba" />
            <SubmitButton label="Probar lectura" pendingLabel="Leyendo medios…" variant="secondary" />
          </ActionForm>
          <ActionForm action={correrAhora} className="flex flex-col gap-2">
            <input type="hidden" name="modo" value="real" />
            <SubmitButton
              label="Correr ahora"
              pendingLabel="Leyendo y redactando… (puede tardar 1-2 min)"
              confirm="Va a leer los medios y publicar notas según la configuración. ¿Seguimos?"
            />
          </ActionForm>
        </div>
      </Section>

      <ActionForm action={guardarEditorial} className="flex flex-col gap-4">
        <Section title="Documento editorial">
          <Field label="Línea editorial" hint="La IA lo lee antes de cada nota. Podés cambiar la mirada, el tono y las reglas cuando quieras.">
            <textarea name="documento" defaultValue={cfg.documento} rows={24} className="field font-mono text-xs leading-relaxed" />
          </Field>
          <Field
            label="Temas que nunca se publican solos"
            hint="Si la nota toca alguno, queda en revisión para que la apruebes. También va a revisión todo hecho sin confirmar."
          >
            <input name="revision_obligatoria" defaultValue={cfg.revision_obligatoria} className="field" />
          </Field>
          <div className="flex flex-wrap gap-4">
            <Field label="Notas máximas por corrida" hint="Cada 20 min. 4 ≈ hasta 280 notas por día como techo.">
              <input name="max_notas_por_corrida" type="number" min={1} max={20} defaultValue={cfg.max_notas_por_corrida} className="field w-24" />
            </Field>
            <Field label="Modelo de IA" hint={`Vacío = ${MODELO_POR_DEFECTO}`}>
              <input name="modelo" defaultValue={cfg.modelo ?? ""} placeholder={MODELO_POR_DEFECTO} className="field w-56 font-mono text-xs" />
            </Field>
          </div>
          <div>
            <SubmitButton label="Guardar línea editorial" />
          </div>
        </Section>
      </ActionForm>

      <Section title="Lo último que leyó">
        {!items?.length && <p className="text-sm text-muted">Todavía no leyó nada.</p>}
        <ul className="flex flex-col divide-y divide-line">
          {(items ?? []).map((it) => {
            const fuente = (it.sources as unknown as { nombre: string } | null)?.nombre;
            return (
              <li key={it.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <a href={it.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-ink">
                    {it.titulo}
                  </a>
                  <p className="font-mono text-xs text-muted">
                    {fuente} · {fecha(it.creado_en)}
                    {it.motivo ? ` · ${it.motivo}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {it.article_id && (
                    <a href={`/admin/articulos/${it.article_id}`} className="font-mono text-xs text-accent">
                      ver nota
                    </a>
                  )}
                  <Badge tone={TONO[it.estado] ?? "muted"}>{it.estado}</Badge>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}
