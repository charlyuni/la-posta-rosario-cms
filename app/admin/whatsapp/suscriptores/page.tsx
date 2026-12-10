import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, Badge, Field, PageHeader, Section, fecha } from "@/components/ui";
import type { WhatsAppSubscriber } from "@/lib/types";
import WhatsAppNav from "../nav";
import { agregarSuscriptor, cambiarEstadoSuscriptor, importarCsv } from "../actions";

export const dynamic = "force-dynamic";
const POR_PAGINA = 50;

export default async function SuscriptoresPage({ searchParams }: { searchParams: { q?: string; estado?: string; p?: string } }) {
  const supabase = await createClient();
  const pagina = Math.max(1, Number(searchParams.p ?? 1));
  const q = (searchParams.q ?? "").trim();

  let query = supabase
    .from("whatsapp_subscribers")
    .select("*", { count: "exact" })
    .order("creado_en", { ascending: false })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (searchParams.estado === "activo" || searchParams.estado === "baja") query = query.eq("estado", searchParams.estado);
  if (q) {
    const digitos = q.replace(/[^0-9]/g, "");
    query = digitos.length >= 3 ? query.ilike("telefono", `%${digitos}%`) : query.ilike("nombre", `%${q}%`);
  }
  const { data, count, error } = await query;
  const subs = (data ?? []) as WhatsAppSubscriber[];
  const paginas = Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA));
  const qs = (p: number) => `?${new URLSearchParams({ ...(q ? { q } : {}), ...(searchParams.estado ? { estado: searchParams.estado } : {}), p: String(p) })}`;

  return (
    <div>
      <PageHeader kicker="WhatsApp" title="Suscriptores">
        Cada alta guarda cuándo y cómo dio su consentimiento (Ley 25.326). Quien escribe BAJA sale de la lista al instante y no se
        reactiva con importaciones.
      </PageHeader>
      <WhatsAppNav actual="/admin/whatsapp/suscriptores" />

      <div className="mb-8 grid grid-cols-2 gap-4">
        <Section title="Agregar uno">
          <ActionForm action={agregarSuscriptor} className="flex flex-col gap-3">
            <Field label="Teléfono" hint="Ej. 341 1234567 (con código de área, sin 0 ni 15)">
              <input name="telefono" required className="field font-mono" inputMode="tel" />
            </Field>
            <Field label="Nombre (opcional)">
              <input name="nombre" className="field" />
            </Field>
            <Field label="¿Cómo dio su consentimiento?">
              <input name="detalle" placeholder="Me lo pidió por mensaje directo de Instagram" className="field" />
            </Field>
            <label className="flex items-start gap-2 text-xs text-muted">
              <input type="checkbox" name="consentimiento" className="mt-0.5 size-4 accent-accent" />
              Confirmo que esta persona aceptó recibir noticias por WhatsApp.
            </label>
            <div>
              <SubmitButton label="Agregar" />
            </div>
          </ActionForm>
        </Section>

        <Section title="Importar lista (CSV)">
          <ActionForm action={importarCsv} className="flex flex-col gap-3">
            <Field label="Archivo .csv" hint="Columnas: telefono, nombre (el nombre es opcional)">
              <input name="archivo" type="file" accept=".csv,text/csv,text/plain" className="text-sm text-muted" />
            </Field>
            <Field label="…o pegá las filas">
              <textarea name="texto" rows={3} placeholder={"3411234567,Ana\n3417654321,Juan"} className="field font-mono text-xs" />
            </Field>
            <Field label="Origen de la lista">
              <input name="origen" required placeholder="Formulario del sorteo de octubre" className="field" />
            </Field>
            <label className="flex items-start gap-2 text-xs text-muted">
              <input type="checkbox" name="consentimiento" className="mt-0.5 size-4 accent-accent" />
              Confirmo que todas estas personas aceptaron recibir noticias por WhatsApp. Mandar a quien no aceptó baja la calidad del
              número y Meta puede bloquearlo.
            </label>
            <div>
              <SubmitButton label="Importar" pendingLabel="Importando…" />
            </div>
          </ActionForm>
        </Section>
      </div>

      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por teléfono o nombre" className="field max-w-xs" />
        <select name="estado" defaultValue={searchParams.estado ?? ""} className="field w-36">
          <option value="">Todos</option>
          <option value="activo">Activos</option>
          <option value="baja">Bajas</option>
        </select>
        <button className="focus-ring rounded-lg border border-line bg-surface2 px-4 py-2 text-sm text-ink">Filtrar</button>
      </form>

      {error && <Alert>{error.message}</Alert>}
      <p className="mb-2 font-mono text-xs text-muted">{count ?? 0} resultados</p>
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left font-mono text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="p-3">Teléfono</th>
              <th className="p-3">Nombre</th>
              <th className="p-3">Origen</th>
              <th className="p-3">Alta</th>
              <th className="p-3">Estado</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {subs.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="p-3 font-mono">+{s.telefono}</td>
                <td className="p-3 text-ink">{s.nombre ?? "—"}</td>
                <td className="p-3 text-muted" title={s.consentimiento_texto}>
                  {s.origen}
                </td>
                <td className="p-3 font-mono text-xs text-muted">{fecha(s.consentimiento_en)}</td>
                <td className="p-3">
                  <Badge tone={s.estado === "activo" ? "ok" : "muted"}>{s.estado}</Badge>
                </td>
                <td className="p-3 text-right">
                  <form action={cambiarEstadoSuscriptor.bind(null, s.id, s.estado === "activo" ? "baja" : "activo")}>
                    <SubmitButton
                      label={s.estado === "activo" ? "Dar de baja" : "Reactivar"}
                      variant="secondary"
                      confirm={s.estado === "baja" ? "Reactivá solo si la persona volvió a pedir recibir noticias. ¿Seguir?" : undefined}
                    />
                  </form>
                </td>
              </tr>
            ))}
            {subs.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-sm text-muted">
                  No hay suscriptores todavía. El formulario del portal y la palabra ALTA por WhatsApp suman gente sola.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          {pagina > 1 && <Link href={qs(pagina - 1)}>← Anterior</Link>}
          <span className="font-mono text-xs text-muted">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && <Link href={qs(pagina + 1)}>Siguiente →</Link>}
        </div>
      )}
    </div>
  );
}
