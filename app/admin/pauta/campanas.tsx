import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Badge, fecha, numero } from "@/components/ui";
import type { AdCampaign } from "@/lib/types";
import { activarCampana, pausarCampana } from "./actions";

const TONO: Record<string, "ok" | "warn" | "error" | "muted"> = { activa: "ok", pausada: "warn", creando: "muted", finalizada: "muted", error: "error" };

export default function Campanas({ campanas, titulos }: { campanas: AdCampaign[]; titulos?: Map<string, string> }) {
  if (!campanas.length) return <p className="text-sm text-muted">Sin campañas todavía.</p>;
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-left font-mono text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="p-3">Campaña</th>
            <th className="p-3 text-right">Alcance</th>
            <th className="p-3 text-right">Clics</th>
            <th className="p-3 text-right">Gasto</th>
            <th className="p-3 text-right">CPC</th>
            <th className="p-3">Estado</th>
            <th className="p-3" />
          </tr>
        </thead>
        <tbody>
          {campanas.map((c) => (
            <tr key={c.id} className="border-b border-line align-top last:border-0">
              <td className="p-3">
                {titulos && <p className="text-ink">{titulos.get(c.article_id) ?? "Nota"}</p>}
                <p className="font-mono text-xs text-muted">
                  ${numero(c.presupuesto_diario)}/día · {c.dias} días · {c.audiencia.radio_km} km · {c.audiencia.edad_min}–{c.audiencia.edad_max}
                  {c.es_politica ? " · política" : ""}
                </p>
                <p className="font-mono text-xs text-muted">
                  {fecha(c.inicio)} → {fecha(c.fin)}
                </p>
                {c.error && <p className="mt-1 text-xs text-danger">{c.error}</p>}
              </td>
              <td className="p-3 text-right tabular-nums">{numero(c.metricas?.alcance)}</td>
              <td className="p-3 text-right tabular-nums">{numero(c.metricas?.clics)}</td>
              <td className="p-3 text-right tabular-nums">${numero(c.metricas?.gasto, 2)}</td>
              <td className="p-3 text-right tabular-nums">${numero(c.metricas?.cpc, 2)}</td>
              <td className="p-3">
                <Badge tone={TONO[c.estado]}>{c.estado}</Badge>
                {c.metricas?.estado_entrega && <p className="mt-1 font-mono text-[0.65rem] text-muted">{c.metricas.estado_entrega.toLowerCase()}</p>}
              </td>
              <td className="p-3 text-right">
                {c.estado === "pausada" && (
                  <ActionForm action={activarCampana.bind(null, c.id)}>
                    <SubmitButton label="Activar" pendingLabel="Activando…" confirm="¿Activar la campaña? Empieza a gastar presupuesto." />
                  </ActionForm>
                )}
                {c.estado === "activa" && (
                  <ActionForm action={pausarCampana.bind(null, c.id)}>
                    <SubmitButton label="Pausar" variant="secondary" pendingLabel="Pausando…" />
                  </ActionForm>
                )}
                {c.campaign_id && (
                  <a
                    href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?selected_campaign_ids=${c.campaign_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 block text-xs"
                  >
                    Ver en Meta
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
