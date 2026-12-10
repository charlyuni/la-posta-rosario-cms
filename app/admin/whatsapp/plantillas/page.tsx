import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Badge, Field, PageHeader, Section, fecha } from "@/components/ui";
import { analizarPlantilla } from "@/lib/meta/whatsapp";
import type { WhatsAppTemplate } from "@/lib/types";
import WhatsAppNav from "../nav";
import { crearPlantilla, sincronizarPlantillas } from "../actions";

export const dynamic = "force-dynamic";

const TONO: Record<string, "ok" | "warn" | "error" | "muted"> = { APPROVED: "ok", PENDING: "warn", REJECTED: "error", PAUSED: "error", DISABLED: "error" };

export default async function PlantillasPage() {
  const supabase = await createClient();
  const [{ data }, { data: site }] = await Promise.all([
    supabase.from("whatsapp_templates").select("*").order("nombre"),
    supabase.from("site_config").select("dominio, nombre_portal").eq("id", 1).single(),
  ]);
  const plantillas = (data ?? []) as WhatsAppTemplate[];
  const dominio = site?.dominio ? `https://${site.dominio.replace(/^https?:\/\//, "")}` : "https://tudominio.com.ar";

  return (
    <div>
      <PageHeader kicker="WhatsApp" title="Plantillas">
        Meta aprueba cada plantilla antes de que puedas usarla. Las noticias suelen quedar como “Marketing”.
      </PageHeader>
      <WhatsAppNav actual="/admin/whatsapp/plantillas" />

      <ActionForm action={sincronizarPlantillas} className="mb-6 flex flex-wrap items-center gap-3">
        <SubmitButton label="Sincronizar con Meta" variant="secondary" pendingLabel="Sincronizando…" />
        <span className="text-xs text-muted">Trae las plantillas y su estado actual desde tu cuenta de WhatsApp Business.</span>
      </ActionForm>

      <ul className="mb-10 flex flex-col gap-2">
        {plantillas.map((t) => {
          const shape = analizarPlantilla(t);
          return (
            <li key={t.id} className="card p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-sm text-ink">
                    {t.nombre} <span className="text-muted">· {t.idioma} · {t.categoria.toLowerCase()}</span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{shape.bodyText}</p>
                  <p className="mt-1 font-mono text-xs text-muted">
                    Encabezado: {shape.headerFormat.toLowerCase()} · {shape.variables.length} variables · sincronizada {fecha(t.sincronizado_en)}
                  </p>
                </div>
                <Badge tone={TONO[t.estado] ?? "muted"}>{t.estado.toLowerCase()}</Badge>
              </div>
            </li>
          );
        })}
        {plantillas.length === 0 && <p className="text-sm text-muted">No hay plantillas. Sincronizá o creá la primera abajo.</p>}
      </ul>

      <Section title="Crear plantilla para notas" className="max-w-3xl">
        <ActionForm action={crearPlantilla} className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-4">
            <Field label="Nombre" hint="minúsculas_y_guiones">
              <input name="nombre" defaultValue="nota_del_dia" required className="field font-mono" />
            </Field>
            <Field label="Idioma">
              <select name="idioma" defaultValue="es_AR" className="field">
                <option value="es_AR">Español (Argentina)</option>
                <option value="es">Español</option>
              </select>
            </Field>
            <Field label="Categoría">
              <select name="categoria" defaultValue="MARKETING" className="field">
                <option value="MARKETING">Marketing</option>
                <option value="UTILITY">Utilidad</option>
              </select>
            </Field>
          </div>
          <Field label="Imagen de ejemplo para el encabezado (opcional)" hint="URL pública de un JPG. Si la dejás vacía, la plantilla va sin imagen.">
            <input name="imagen_ejemplo" type="url" className="field" />
          </Field>
          <Field label="Cuerpo" hint="{{1}} título, {{2}} bajada. Meta no acepta que el texto empiece o termine con una variable.">
            <textarea
              name="cuerpo"
              rows={4}
              required
              className="field"
              defaultValue={"📰 *{{1}}*\n\n{{2}}\n\nLeé la nota completa en el botón de abajo."}
            />
          </Field>
          <Field label="Ejemplos de las variables" hint='Uno por variable, separados por "|"'>
            <input
              name="ejemplos"
              className="field"
              defaultValue="Corte de agua en el centro de Rosario | Aguas Santafesinas anunció trabajos para este jueves de 8 a 14"
            />
          </Field>
          <Field label="Pie">
            <input name="pie" defaultValue="Escribí BAJA para dejar de recibir noticias" maxLength={60} className="field" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Texto del botón">
              <input name="boton_texto" defaultValue="Leer la nota" maxLength={25} className="field" />
            </Field>
            <Field label="URL del botón" hint="{{1}} se reemplaza por categoría/slug de la nota">
              <input name="boton_url" defaultValue={`${dominio}/{{1}}`} className="field font-mono text-xs" />
            </Field>
          </div>
          <div>
            <SubmitButton label="Enviar a aprobación" pendingLabel="Enviando…" />
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
