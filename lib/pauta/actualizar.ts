import type { SupabaseClient } from "@supabase/supabase-js";
import { obtenerMetricas } from "@/lib/meta/ads";
import { errorMessage } from "@/lib/meta/graph";
import type { AdCampaign } from "@/lib/types";

/** Trae métricas de Meta y marca como finalizadas las campañas vencidas. */
export async function actualizarMetricas(db: SupabaseClient, campanas: AdCampaign[]) {
  for (const c of campanas) {
    if (!c.campaign_id) continue;
    try {
      const metricas = await obtenerMetricas(c.campaign_id);
      const vencida = new Date(c.fin).getTime() < Date.now();
      await db
        .from("ad_campaigns")
        .update({
          metricas,
          metricas_en: new Date().toISOString(),
          estado: vencida && c.estado === "activa" ? "finalizada" : c.estado,
        })
        .eq("id", c.id);
    } catch (err) {
      await db.from("ad_campaigns").update({ error: errorMessage(err).slice(0, 500) }).eq("id", c.id);
    }
  }
}
