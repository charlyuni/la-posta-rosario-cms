import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, Badge, PageHeader, Stat, fecha, numero } from "@/components/ui";
import type { BroadcastStats, WhatsAppBroadcast, WhatsAppMessage } from "@/lib/types";
import WhatsAppNav from "./nav";
import { cancelarEnvio, responder } from "./actions";

export const dynamic = "force-dynamic";

const TONO: Record<string, "muted" | "ok" | "warn" | "error"> = {
  en_cola: "warn",
  enviando: "warn",
  completado: "ok",
  cancelado: "muted",
  error: "error",
};

export default async function WhatsAppPage({ searchParams }: { searchParams: { envio?: string; total?: string } }) {
  const supabase = await createClient();
  const hace24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

  const [activos, bajas, enviadosHoy, { data: broadcasts, error }, { data: entrantes }] = await Promise.all([
    supabase.from("whatsapp_subscribers").select("id", { count: "exact", head: true }).eq("estado", "activo"),
    supabase.from("whatsapp_subscribers").select("id", { count: "exact", head: true }).eq("estado", "baja"),
    supabase
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("direccion", "saliente")
      .in("estado", ["enviado", "entregado", "leido"])
      .gte("creado_en", hace24),
    supabase.from("whatsapp_broadcasts").select("*").order("creado_en", { ascending: false }).limit(20),
    supabase.from("whatsapp_messages").select("*").eq("direccion", "entrante").order("creado_en", { ascending: false }).limit(30),
  ]);

  const ids = (broadcasts ?? []).map((b) => b.id);
  const { data: stats } = ids.length
    ? await supabase.from("whatsapp_broadcast_stats").select("*").in("broadcast_id", ids)
    : { data: [] as BroadcastStats[] };
  const statsById = new Map((stats ?? []).map((s) => [s.broadcast_id, s as BroadcastStats]));

  return (
    <div>
      <PageHeader kicker="WhatsApp" title="Noticias por WhatsApp">
        Solo se puede escribir primero con plantillas aprobadas por Meta y a personas que aceptaron recibir mensajes. Cada mensaje de
        plantilla de marketing se cobra.
      </PageHeader>
      <WhatsAppNav actual="/admin/whatsapp" />

      {searchParams.envio && (
        <div className="mb-6">
          <Alert kind="ok">
            Envío creado para {searchParams.total} destinatarios. Los primeros ya salieron; el resto sale en tandas cada minuto.
          </Alert>
        </div>
      )}
      {error && <Alert>No se pudieron cargar los envíos: {error.message}</Alert>}

      <div className="mb-8 grid grid-cols-3 gap-4">
        <Stat label="Suscriptores activos" value={numero(activos.count)} tone="text-accent2" />
        <Stat label="Bajas" value={numero(bajas.count)} />
        <Stat label="Enviados últimas 24 h" value={numero(enviadosHoy.count)} tone="text-accent" />
      </div>

      <section className="mb-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-xl font-bold text-ink">Envíos</h2>
          <Link href="/admin/whatsapp/enviar" className="focus-ring rounded-lg bg-accent px-4 py-2 text-sm font-medium text-bg no-underline">
            + Nuevo envío
          </Link>
        </div>
        {(broadcasts ?? []).length === 0 ? (
          <p className="text-sm text-muted">Todavía no hiciste ningún envío.</p>
        ) : (
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left font-mono text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="p-3">Envío</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">Entregados</th>
                  <th className="p-3 text-right">Leídos</th>
                  <th className="p-3 text-right">Fallidos</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {(broadcasts as WhatsAppBroadcast[]).map((b) => {
                  const s = statsById.get(b.id);
                  return (
                    <tr key={b.id} className="border-b border-line last:border-0">
                      <td className="p-3">
                        <p className="text-ink">{b.titulo}</p>
                        <p className="font-mono text-xs text-muted">
                          {fecha(b.creado_en)} · {b.plantilla_nombre}
                        </p>
                      </td>
                      <td className="p-3 text-right tabular-nums">{numero(b.total)}</td>
                      <td className="p-3 text-right tabular-nums">{numero(s?.entregados)}</td>
                      <td className="p-3 text-right tabular-nums">{numero(s?.leidos)}</td>
                      <td className="p-3 text-right tabular-nums text-danger">{numero(s?.fallidos)}</td>
                      <td className="p-3">
                        <Badge tone={TONO[b.estado]}>{b.estado.replace("_", " ")}</Badge>
                        {s && s.pendientes > 0 && <p className="mt-1 font-mono text-xs text-muted">{numero(s.pendientes)} en cola</p>}
                      </td>
                      <td className="p-3 text-right">
                        {(b.estado === "en_cola" || b.estado === "enviando") && (
                          <form action={cancelarEnvio.bind(null, b.id)}>
                            <SubmitButton label="Cancelar" variant="danger" confirm="¿Cancelar los mensajes que todavía no salieron?" />
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-1 font-serif text-xl font-bold text-ink">Mensajes recibidos</h2>
        <p className="mb-3 text-sm text-muted">
          Las bajas (“BAJA”) y altas (“ALTA”) se procesan solas. Podés responder gratis hasta 24 h después del último mensaje de la persona.
        </p>
        {(entrantes ?? []).length === 0 ? (
          <p className="text-sm text-muted">Sin mensajes por ahora.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(entrantes as WhatsAppMessage[]).map((m) => {
              const abierta = m.creado_en > hace24;
              return (
                <li key={m.id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-mono text-xs text-muted">
                        +{m.telefono} · {fecha(m.creado_en)}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-ink">{m.contenido}</p>
                    </div>
                    <Badge tone={abierta ? "ok" : "muted"}>{abierta ? "ventana abierta" : "ventana cerrada"}</Badge>
                  </div>
                  {abierta && (
                    <ActionForm action={responder} className="mt-3 flex flex-wrap gap-2">
                      <input type="hidden" name="telefono" value={m.telefono} />
                      <input name="texto" placeholder="Responder…" className="field flex-1" maxLength={4096} />
                      <SubmitButton label="Enviar" variant="secondary" pendingLabel="Enviando…" />
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
