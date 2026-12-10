import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadMetaConfig } from "@/lib/meta/config";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, Field, PageHeader, Section } from "@/components/ui";
import { promocionar } from "@/app/admin/pauta/actions";

export const dynamic = "force-dynamic";

export default async function PromocionarPage({ params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data: nota } = await supabase.from("articles").select("id, titulo, categoria_id, estado").eq("id", params.id).maybeSingle();
  if (!nota) notFound();
  let meta;
  try {
    meta = await loadMetaConfig(supabase);
  } catch (err) {
    return <Alert>{(err as Error).message}</Alert>;
  }
  const esPolitica = !!nota.categoria_id && meta.categorias_politicas.includes(nota.categoria_id);

  return (
    <div>
      <PageHeader kicker="Pauta" title="Promocionar nota">
        {nota.titulo}
      </PageHeader>
      <ActionForm action={promocionar.bind(null, nota.id)} className="flex max-w-3xl flex-col gap-6">
        <Section title="Presupuesto">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Presupuesto diario (ARS)" hint="Meta puede gastar hasta un 75% más un día puntual, pero no se pasa del total semanal">
              <input name="presupuesto" type="number" min={1} step="any" defaultValue={meta.pauta_presupuesto_diario} required className="field" />
            </Field>
            <Field label="Días">
              <input name="dias" type="number" min={1} max={30} defaultValue={meta.pauta_dias} required className="field" />
            </Field>
          </div>
        </Section>
        <Section title="Audiencia">
          <div className="grid grid-cols-3 gap-4">
            <Field label="Latitud">
              <input name="latitud" type="number" step="any" defaultValue={meta.pauta_latitud} className="field font-mono" />
            </Field>
            <Field label="Longitud">
              <input name="longitud" type="number" step="any" defaultValue={meta.pauta_longitud} className="field font-mono" />
            </Field>
            <Field label="Radio (km)">
              <input name="radio_km" type="number" min={1} max={80} defaultValue={meta.pauta_radio_km} className="field" />
            </Field>
            <Field label="Edad mínima">
              <input name="edad_min" type="number" min={18} max={65} defaultValue={meta.pauta_edad_min} className="field" />
            </Field>
            <Field label="Edad máxima">
              <input name="edad_max" type="number" min={18} max={65} defaultValue={meta.pauta_edad_max} className="field" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name="instagram" defaultChecked={!!meta.instagram_user_id} disabled={!meta.instagram_user_id} className="size-4 accent-accent" />
            Mostrar también en Instagram
          </label>
        </Section>
        <Section title="Revisión">
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="es_politica" defaultChecked={esPolitica} className="mt-0.5 size-4 accent-accent" />
            <span>
              Es un tema social, electoral o político
              <span className="block text-xs text-muted">
                Meta lo exige para notas de política, economía, seguridad, salud pública, etc. Necesita la autorización y el descargo “Pagado por”.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name="activar" className="size-4 accent-accent" />
            Activar apenas se cree (si no, queda en pausa para revisarla)
          </label>
        </Section>
        <div>
          <SubmitButton label="Crear campaña" pendingLabel="Creando en Meta…" />
        </div>
      </ActionForm>
    </div>
  );
}
