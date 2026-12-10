import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadMetaConfig } from "@/lib/meta/config";
import { diagnosticar } from "@/lib/meta/diagnostico";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, Badge, Field, PageHeader, Section } from "@/components/ui";
import { guardarMeta } from "./actions";

export const dynamic = "force-dynamic";

export default async function MetaPage({ searchParams }: { searchParams: { probar?: string } }) {
  const supabase = await createClient();
  let meta;
  try {
    meta = await loadMetaConfig(supabase);
  } catch (err) {
    return <Alert>{(err as Error).message}</Alert>;
  }
  const [{ data: site }, { data: categories }, { data: plantillas }] = await Promise.all([
    supabase.from("site_config").select("meta_verificacion_dominio, meta_pixel_id, whatsapp_alta_activa, dominio").eq("id", 1).single(),
    supabase.from("categories").select("id, nombre").order("orden"),
    supabase.from("whatsapp_templates").select("nombre, idioma").eq("estado", "APPROVED").order("nombre"),
  ]);

  const chequeos = searchParams.probar ? await diagnosticar(meta) : null;
  const panelUrl = process.env.PANEL_URL ?? "https://TU-PANEL";

  return (
    <div>
      <PageHeader kicker="Integraciones" title="Conexión con Meta">
        Facebook, Instagram, WhatsApp y pauta. Los IDs se cargan acá; el token del usuario del sistema y el secreto de la app van
        en las variables de entorno del panel (nunca en la base).
      </PageHeader>

      <div className="card mb-8 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-bold text-ink">Estado de la conexión</h2>
          <Link href="/admin/meta?probar=1" className="focus-ring rounded-lg border border-line bg-surface2 px-4 py-2 text-sm text-ink no-underline">
            Probar conexión
          </Link>
        </div>
        {chequeos ? (
          <ul className="mt-4 flex flex-col gap-2">
            {chequeos.map((c) => (
              <li key={c.nombre} className="flex items-start justify-between gap-4 border-t border-line pt-2 text-sm">
                <span className="text-ink">{c.nombre}</span>
                <span className="flex items-center gap-2 text-right">
                  <span className="text-xs text-muted">{c.detalle}</span>
                  <Badge tone={c.ok ? "ok" : "error"}>{c.ok ? "ok" : "revisar"}</Badge>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Tocá “Probar conexión” para verificar cada cuenta contra la API de Meta.</p>
        )}
        <div className="mt-4 rounded-lg border border-line bg-surface2 p-3 font-mono text-xs text-muted">
          Webhook de WhatsApp (en la app de Meta → WhatsApp → Configuración):
          <br />
          <span className="text-ink">{panelUrl}/api/whatsapp/webhook</span> · token de verificación = WHATSAPP_VERIFY_TOKEN · campo{" "}
          <span className="text-ink">messages</span>
        </div>
      </div>

      <ActionForm action={guardarMeta} className="flex max-w-3xl flex-col gap-6">
        <Section title="Cuentas (IDs)">
          <div className="grid grid-cols-2 gap-4">
            <Field label="ID de la Página de Facebook" hint="Página → Información → Transparencia, o Configuración del negocio → Páginas">
              <input name="page_id" defaultValue={meta.page_id ?? ""} className="field font-mono" inputMode="numeric" />
            </Field>
            <Field label="ID de la cuenta de Instagram" hint="Configuración del negocio → Cuentas de Instagram">
              <input name="instagram_user_id" defaultValue={meta.instagram_user_id ?? ""} className="field font-mono" inputMode="numeric" />
            </Field>
            <Field label="ID de la cuenta de WhatsApp Business (WABA)" hint="App de Meta → WhatsApp → Configuración de la API">
              <input name="waba_id" defaultValue={meta.waba_id ?? ""} className="field font-mono" inputMode="numeric" />
            </Field>
            <Field label="ID del número de WhatsApp" hint="“Identificador del número de teléfono”, no el número en sí">
              <input name="whatsapp_phone_number_id" defaultValue={meta.whatsapp_phone_number_id ?? ""} className="field font-mono" inputMode="numeric" />
            </Field>
            <Field label="ID de la cuenta publicitaria" hint="act_123… o solo el número">
              <input name="ad_account_id" defaultValue={meta.ad_account_id ?? ""} className="field font-mono" />
            </Field>
          </div>
        </Section>

        <Section title="Portal (verificación y medición)">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Código de verificación de dominio" hint="Pegá el meta tag entero o solo el valor de content">
              <input name="meta_verificacion_dominio" defaultValue={site?.meta_verificacion_dominio ?? ""} className="field font-mono" />
            </Field>
            <Field label="ID del Pixel de Meta" hint="Administrador de eventos → Orígenes de datos">
              <input name="meta_pixel_id" defaultValue={site?.meta_pixel_id ?? ""} className="field font-mono" inputMode="numeric" />
            </Field>
          </div>
          <label className="flex items-center gap-3 text-sm text-ink">
            <input type="checkbox" name="whatsapp_alta_activa" defaultChecked={site?.whatsapp_alta_activa ?? true} className="size-4 accent-accent" />
            Mostrar el formulario “Recibí las noticias por WhatsApp” en el portal
          </label>
        </Section>

        <Section title="Publicación en redes">
          <label className="flex items-center gap-3 text-sm text-ink">
            <input type="checkbox" name="publicar_facebook" defaultChecked={meta.publicar_facebook} className="size-4 accent-accent" />
            Publicar en Facebook cada nota que pasa a “publicado”
          </label>
          <label className="flex items-center gap-3 text-sm text-ink">
            <input type="checkbox" name="publicar_instagram" defaultChecked={meta.publicar_instagram} className="size-4 accent-accent" />
            Publicar en Instagram (requiere imagen de portada)
          </label>
          <Field label="Hashtags para Instagram">
            <input name="hashtags" defaultValue={meta.hashtags} className="field" />
          </Field>
          <p className="text-xs text-muted">
            La publicación automática además necesita “Publicar en redes automáticamente” activado en Configuración y el webhook
            de la base configurado (ver README).
          </p>
        </Section>

        <Section title="WhatsApp">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Plantilla por defecto para enviar notas">
              <select name="whatsapp_plantilla_default" defaultValue={meta.whatsapp_plantilla_default ?? ""} className="field">
                <option value="">—</option>
                {(plantillas ?? []).map((p) => (
                  <option key={`${p.nombre}-${p.idioma}`} value={p.nombre}>
                    {p.nombre} ({p.idioma})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Idioma por defecto">
              <input name="whatsapp_idioma_default" defaultValue={meta.whatsapp_idioma_default} className="field font-mono" />
            </Field>
          </div>
        </Section>

        <Section title="Pauta: valores por defecto">
          <div className="grid grid-cols-3 gap-4">
            <Field label="Presupuesto diario" hint="En la moneda de la cuenta (ARS)">
              <input name="pauta_presupuesto_diario" type="number" min={1} step="any" defaultValue={meta.pauta_presupuesto_diario} className="field" />
            </Field>
            <Field label="Días">
              <input name="pauta_dias" type="number" min={1} max={30} defaultValue={meta.pauta_dias} className="field" />
            </Field>
            <Field label="Radio (km)">
              <input name="pauta_radio_km" type="number" min={1} max={80} defaultValue={meta.pauta_radio_km} className="field" />
            </Field>
            <Field label="Latitud del centro">
              <input name="pauta_latitud" type="number" step="any" defaultValue={meta.pauta_latitud} className="field font-mono" />
            </Field>
            <Field label="Longitud del centro">
              <input name="pauta_longitud" type="number" step="any" defaultValue={meta.pauta_longitud} className="field font-mono" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Edad mín.">
                <input name="pauta_edad_min" type="number" min={18} max={65} defaultValue={meta.pauta_edad_min} className="field" />
              </Field>
              <Field label="Edad máx.">
                <input name="pauta_edad_max" type="number" min={18} max={65} defaultValue={meta.pauta_edad_max} className="field" />
              </Field>
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Categorías que se pautan como “temas sociales, elecciones o política”</p>
            <div className="flex flex-wrap gap-3">
              {(categories ?? []).map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    name="categorias_politicas"
                    value={c.id}
                    defaultChecked={meta.categorias_politicas.includes(c.id)}
                    className="size-4 accent-accent"
                  />
                  {c.nombre}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">
              Meta exige la autorización de anuncios políticos y el descargo “Pagado por” para estas notas; si no, rechaza el anuncio.
            </p>
          </div>
        </Section>

        <div>
          <SubmitButton label="Guardar" pendingLabel="Guardando…" />
        </div>
      </ActionForm>
    </div>
  );
}
